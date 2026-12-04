-- Follow-up hardening (builds on 20261204000103; nothing there is reverted).
--
--  1. Five privileged functions: replace the plain role comparison with an
--     explicit active-Business-Owner check (defense in depth on top of the
--     NULL-safe get_my_role()).
--  2. Xendit payouts: persistent attempt/reference tracking and an atomic
--     claim function so retries reuse a stable reference and an uncertain
--     outcome can never be re-submitted as a new payout.
--  3. Laboratory assessments: one database-side moisture assessment function
--     (the single source of truth) and triggers that reject results saved
--     through the API that do not match the PCA table.
--
-- Additive and backward compatible. Existing rows keep their values; the only
-- data touched is a flag backfill on payments that are already Failed.

-- ── 1. Active Business Owner checks in the five privileged functions ────────
-- The bodies are rewritten in place from the live definitions so they cannot
-- drift from what is deployed. Ownership and grants are preserved by
-- CREATE OR REPLACE. Fails loudly if a pattern is not found.
DO $$
DECLARE
  v_sig   TEXT;
  v_def   TEXT;
  v_new   TEXT;
  v_oid   REGPROCEDURE;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.record_audit_log(text,character varying,uuid)',
    'public.record_copra_sale(date,numeric)',
    'public.record_copra_sale(date,numeric,numeric)',
    'public.apply_delivery_correction(uuid,numeric)',
    'public.apply_delivery_correction_reverse_rejection(uuid,numeric)',
    'public.clear_issue_evidence(uuid)',
    'public.apply_weight_correction(uuid,date,text,numeric,numeric,integer,text)'
  ] LOOP
    v_oid := to_regprocedure(v_sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'Function % was not found', v_sig;
    END IF;
    v_def := pg_get_functiondef(v_oid);
    IF v_def LIKE '%has_active_role(''Business Owner'')%' THEN
      CONTINUE; -- already rewritten (safe to re-run)
    END IF;
    v_new := v_def;
    v_new := REPLACE(v_new, 'IF public.get_my_role() <> ''Business Owner'' THEN',
                            'IF NOT public.has_active_role(''Business Owner'') THEN');
    v_new := REPLACE(v_new, 'IF public.get_my_role() IS DISTINCT FROM ''Business Owner'' THEN',
                            'IF NOT public.has_active_role(''Business Owner'') THEN');
    v_new := REPLACE(v_new, 'IF COALESCE(public.get_my_role(), '''') <> ''Business Owner'' THEN',
                            'IF NOT public.has_active_role(''Business Owner'') THEN');
    IF v_new = v_def THEN
      RAISE EXCEPTION 'No role check pattern found in %', v_sig;
    END IF;
    EXECUTE v_new;
  END LOOP;
END;
$$;

-- ── 2. Xendit payout tracking ───────────────────────────────────────────────
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payout_reference_id      TEXT,
  ADD COLUMN IF NOT EXISTS payout_attempt           INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payout_claimed_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payout_sent_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payout_failure_confirmed BOOLEAN NOT NULL DEFAULT FALSE;

-- Payments that are already Failed predate this tracking; their history cannot
-- be reconstructed, so they stay retryable exactly as before.
UPDATE public.payments SET payout_failure_confirmed = TRUE
WHERE payment_status = 'Failed' AND NOT payout_failure_confirmed;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_payout_reference
  ON public.payments (payout_reference_id) WHERE payout_reference_id IS NOT NULL;

-- Browser clients may never change payout bookkeeping or status fields.
CREATE OR REPLACE FUNCTION public.guard_payment_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.payment_status <> 'Pending' OR NEW.paid_manually OR NEW.paid_by IS NOT NULL
       OR NEW.reference_number IS NOT NULL OR NEW.payment_date IS NOT NULL
       OR NEW.xendit_payout_id IS NOT NULL OR NEW.payout_reference_id IS NOT NULL
       OR NEW.payout_attempt <> 0 OR NEW.payout_sent_at IS NOT NULL
       OR NEW.payout_claimed_at IS NOT NULL
       OR NEW.payout_failure_confirmed THEN
      RAISE EXCEPTION 'Payment status fields cannot be set directly' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.payment_status, NEW.payment_method, NEW.reference_number, NEW.payment_date,
      NEW.paid_manually, NEW.paid_by, NEW.total_amount, NEW.supplier_id,
      NEW.xendit_payout_id, NEW.payout_reference_id, NEW.payout_attempt,
      NEW.payout_sent_at, NEW.payout_claimed_at, NEW.payout_failure_confirmed)
     IS DISTINCT FROM
     (OLD.payment_status, OLD.payment_method, OLD.reference_number, OLD.payment_date,
      OLD.paid_manually, OLD.paid_by, OLD.total_amount, OLD.supplier_id,
      OLD.xendit_payout_id, OLD.payout_reference_id, OLD.payout_attempt,
      OLD.payout_sent_at, OLD.payout_claimed_at, OLD.payout_failure_confirmed) THEN
    RAISE EXCEPTION 'Payment status fields can only be changed through authorized payment operations'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- Atomic payout claim shared by process-payment and auto-release-payments.
--   Pending                      -> claimed; the reference is reused if it was never sent
--   Failed (confirmed)           -> claimed with a NEW attempt and reference
--   Failed (unconfirmed)         -> refused; must be reconciled first
--   Processing / Released        -> refused
-- The row lock serializes simultaneous requests: only one wins.
CREATE OR REPLACE FUNCTION public.claim_payment_payout(p_payment_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p       public.payments;
  v_attempt INTEGER;
  v_ref     TEXT;
  v_reused  BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_p FROM public.payments WHERE payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'not_found');
  END IF;
  IF v_p.payment_status = 'Released' THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'released');
  END IF;
  IF v_p.payment_status = 'Processing' THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'processing');
  END IF;
  IF v_p.payment_status = 'Failed' AND NOT v_p.payout_failure_confirmed THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'unconfirmed_failure');
  END IF;
  IF v_p.payment_status = 'Pending' AND v_p.payout_sent_at IS NOT NULL THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'unresolved');
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_manual_records WHERE payment_id = p_payment_id) THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'paid_manually');
  END IF;

  IF v_p.payment_status = 'Pending' AND v_p.payout_reference_id IS NOT NULL THEN
    v_attempt := v_p.payout_attempt;
    v_ref     := v_p.payout_reference_id;
    v_reused  := TRUE;
  ELSE
    v_attempt := v_p.payout_attempt + 1;
    v_ref     := 'coptrax-' || p_payment_id::TEXT || '-' || v_attempt::TEXT;
  END IF;

  UPDATE public.payments
     SET payment_status           = 'Processing',
         payout_reference_id      = v_ref,
         payout_attempt           = v_attempt,
         payout_claimed_at        = NOW(),
         payout_sent_at           = NULL,
         payout_failure_confirmed = FALSE,
         xendit_payout_id         = CASE WHEN v_reused THEN xendit_payout_id ELSE NULL END
   WHERE payment_id = p_payment_id;

  RETURN JSONB_BUILD_OBJECT(
    'claimed', TRUE, 'reference_id', v_ref, 'attempt', v_attempt,
    'reused', v_reused, 'total_amount', v_p.total_amount,
    'supplier_id', v_p.supplier_id, 'payment_week', v_p.payment_week);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_payment_payout(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_payment_payout(UUID) TO service_role;

-- ── 3. Laboratory moisture assessment (single source of truth) ─────────────
-- Rules (unchanged): MC > 20.2 cc rejects; MC < 5.0 cc has 0% deduction;
-- 5.0 to 20.2 cc uses the literal PCA table row for the value rounded to 0.1
-- (5.0 cc = 2.0%). A missing row is an error, never a default.
CREATE OR REPLACE FUNCTION public._assess_moisture(p_mc NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id INTEGER;
  v_pct NUMERIC;
BEGIN
  IF p_mc IS NULL OR p_mc < 0 OR p_mc > 100 THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'error', 'Enter a valid moisture content between 0 and 100 cc.');
  END IF;
  IF p_mc > 20.2 THEN
    RETURN JSONB_BUILD_OBJECT('ok', TRUE, 'result', 'Rejected', 'discount_value', NULL, 'discount_id', NULL);
  END IF;
  IF p_mc < 5.0 THEN
    RETURN JSONB_BUILD_OBJECT('ok', TRUE, 'result', 'Accepted', 'discount_value', 0, 'discount_id', NULL);
  END IF;
  SELECT discount_id, discount_value INTO v_id, v_pct
    FROM public.pca_discount_table WHERE moisture_content_pct = ROUND(p_mc, 1);
  IF NOT FOUND THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'error', 'No PCA table entry exists for ' || ROUND(p_mc, 1)::TEXT || ' cc.');
  END IF;
  RETURN JSONB_BUILD_OBJECT('ok', TRUE, 'result', 'Accepted', 'discount_value', v_pct, 'discount_id', v_id);
END;
$$;
-- Pure reference lookup; the write triggers run as the caller and need it.
REVOKE ALL ON FUNCTION public._assess_moisture(NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._assess_moisture(NUMERIC) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assess_moisture(p_mc NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.require_active_role('Laboratory Staff', 'Business Owner');
  RETURN public._assess_moisture(p_mc);
END;
$$;
REVOKE ALL ON FUNCTION public.assess_moisture(NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assess_moisture(NUMERIC) TO authenticated, service_role;

-- Applies only to direct client writes (authenticated). SECURITY DEFINER
-- correction functions (the Business Owner override workflow) run as the
-- function owner and are not affected.
CREATE OR REPLACE FUNCTION public.validate_quality_result()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_insp     public.laboratory_inspections;
  v_status   public.delivery_status_enum;
  v_a        JSONB;
  v_stated   NUMERIC;
  v_expected NUMERIC;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF NOT public.has_active_role('Laboratory Staff') THEN
    RAISE EXCEPTION 'Only active Laboratory Staff can save a quality result' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_insp FROM public.laboratory_inspections WHERE inspection_id = NEW.inspection_id;
  IF NOT FOUND OR v_insp.delivery_id <> NEW.delivery_id OR v_insp.lab_staff_id <> auth.uid() THEN
    RAISE EXCEPTION 'The quality result must belong to your own inspection of this delivery' USING ERRCODE = '42501';
  END IF;

  SELECT delivery_status INTO v_status FROM public.deliveries WHERE delivery_id = NEW.delivery_id;
  IF v_status IS DISTINCT FROM 'Weighed' THEN
    RAISE EXCEPTION 'This delivery is not waiting for a laboratory assessment' USING ERRCODE = '22023';
  END IF;

  v_a := public._assess_moisture(v_insp.moisture_content_pct);
  IF NOT (v_a->>'ok')::BOOLEAN THEN
    RAISE EXCEPTION '%', v_a->>'error' USING ERRCODE = '22023';
  END IF;
  IF NEW.result::TEXT <> v_a->>'result' THEN
    RAISE EXCEPTION 'The result does not match the moisture content and PCA table' USING ERRCODE = '22023';
  END IF;

  IF NEW.result = 'Accepted' THEN
    v_expected := COALESCE((v_a->>'discount_value')::NUMERIC, 0);
    v_stated   := (REGEXP_MATCH(COALESCE(NEW.remarks, ''), 'Deduction:\s*([0-9]+(?:\.[0-9]+)?)\s*%'))[1]::NUMERIC;
    IF v_stated IS NULL OR v_stated <> v_expected THEN
      RAISE EXCEPTION 'The stated deduction does not match the PCA table' USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_quality_result ON public.quality_results;
CREATE TRIGGER validate_quality_result
  BEFORE INSERT ON public.quality_results
  FOR EACH ROW EXECUTE FUNCTION public.validate_quality_result();

-- A laboratory user cannot set a final delivery status that contradicts the
-- stored quality result (e.g. Accepted after a Rejected assessment).
CREATE OR REPLACE FUNCTION public.guard_lab_delivery_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_result public.quality_result_enum;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     OR NEW.delivery_status IS NOT DISTINCT FROM OLD.delivery_status
     OR NEW.delivery_status NOT IN ('Accepted', 'Rejected')
     OR OLD.delivery_source <> 'Contract-based'
     OR NOT public.has_active_role('Laboratory Staff') THEN
    RETURN NEW;
  END IF;

  SELECT q.result INTO v_result FROM public.quality_results q
   WHERE q.delivery_id = NEW.delivery_id
   ORDER BY q.evaluated_at DESC, q.quality_id DESC LIMIT 1;
  IF v_result IS NULL OR v_result::TEXT <> NEW.delivery_status::TEXT THEN
    RAISE EXCEPTION 'The delivery status must match its saved quality result' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_lab_delivery_status ON public.deliveries;
CREATE TRIGGER guard_lab_delivery_status
  BEFORE UPDATE OF delivery_status ON public.deliveries
  FOR EACH ROW EXECUTE FUNCTION public.guard_lab_delivery_status();
