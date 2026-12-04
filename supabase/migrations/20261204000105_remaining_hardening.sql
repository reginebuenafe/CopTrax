-- Remaining hardening (builds on 20261204000103 and 20261204000104; nothing
-- there is reverted).
--
--  A. AI negotiator: persistent per-proposal claim + atomic counteroffer so a
--     proposal is processed once however many callers or retries arrive.
--  B. Contract signing: one signature per (contract, signer role), and atomic
--     "signature + status change" functions.
--  C. Business dates: Asia/Manila calendar date for the date-only business
--     rules; weighed deliveries always take today's Manila date server-side.
--  D. Laboratory submission: one atomic function (inspection, quality result,
--     delivery status, inventory) with a recorded, recoverable notification.
--  E. Server-side rate limiter for the pre-registration ID scan.
--
-- Additive and backward compatible. Existing rows are never deleted or edited.
-- Unique constraints are only created when no duplicate rows exist; otherwise a
-- WARNING lists them and the functions below still enforce uniqueness.

-- ── 0. Philippine business date ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.manila_today()
RETURNS DATE
LANGUAGE sql
STABLE
SET search_path = ''
AS $$ SELECT (now() AT TIME ZONE 'Asia/Manila')::DATE $$;

GRANT EXECUTE ON FUNCTION public.manila_today() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.manila_today() FROM PUBLIC, anon;

-- ── A. AI negotiator idempotency ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_negotiation_claims (
  proposal_id  UUID PRIMARY KEY REFERENCES public.proposal_forms(proposal_id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('processing', 'completed', 'skipped', 'failed')),
  action       TEXT,
  attempts     INTEGER NOT NULL DEFAULT 1,
  claimed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
ALTER TABLE public.ai_negotiation_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_negotiation_claims FROM anon, authenticated;

-- Claims a proposal for processing. Only the first caller wins; a failed or
-- stalled (> 5 minutes) claim can be taken again. Refuses proposals that are no
-- longer the current Pending offer (resolved manually, or superseded).
CREATE OR REPLACE FUNCTION public.claim_ai_negotiation(p_proposal_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p      public.proposal_forms;
  v_latest UUID;
  v_rows   INTEGER;
BEGIN
  SELECT * INTO v_p FROM public.proposal_forms WHERE proposal_id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'not_found');
  END IF;
  IF v_p.proposal_status <> 'Pending' THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'not_pending');
  END IF;
  SELECT proposal_id INTO v_latest FROM public.proposal_forms
   WHERE conversation_id = v_p.conversation_id
   ORDER BY submitted_at DESC, proposal_id DESC LIMIT 1;
  IF v_latest IS DISTINCT FROM p_proposal_id THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'superseded');
  END IF;

  INSERT INTO public.ai_negotiation_claims (proposal_id, status)
  VALUES (p_proposal_id, 'processing')
  ON CONFLICT (proposal_id) DO UPDATE
     SET status = 'processing', claimed_at = now(), completed_at = NULL,
         attempts = public.ai_negotiation_claims.attempts + 1
   WHERE public.ai_negotiation_claims.status = 'failed'
      OR (public.ai_negotiation_claims.status = 'processing'
          AND public.ai_negotiation_claims.claimed_at < now() - INTERVAL '5 minutes');
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RETURN JSONB_BUILD_OBJECT('claimed', FALSE, 'reason', 'already_claimed');
  END IF;
  RETURN JSONB_BUILD_OBJECT('claimed', TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_ai_negotiation(p_proposal_id UUID, p_status TEXT, p_action TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.ai_negotiation_claims
     SET status = p_status, action = p_action, completed_at = now()
   WHERE proposal_id = p_proposal_id AND p_status IN ('completed', 'skipped', 'failed');
$$;

-- The counteroffer, the Modified status of the original and the supplier
-- notification happen in one transaction, and only while the proposal is still
-- the current Pending offer (a manual Business Owner response wins).
CREATE OR REPLACE FUNCTION public.ai_counteroffer(p_proposal_id UUID, p_price NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p      public.proposal_forms;
  v_conv   public.conversations;
  v_latest UUID;
  v_new    UUID;
BEGIN
  IF p_price IS NULL OR p_price <= 0 THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'invalid_price');
  END IF;
  SELECT * INTO v_p FROM public.proposal_forms WHERE proposal_id = p_proposal_id FOR UPDATE;
  IF NOT FOUND OR v_p.proposal_status <> 'Pending' THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_pending');
  END IF;
  SELECT proposal_id INTO v_latest FROM public.proposal_forms
   WHERE conversation_id = v_p.conversation_id
   ORDER BY submitted_at DESC, proposal_id DESC LIMIT 1;
  IF v_latest IS DISTINCT FROM p_proposal_id THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'superseded');
  END IF;
  SELECT * INTO v_conv FROM public.conversations WHERE conversation_id = v_p.conversation_id;

  UPDATE public.proposal_forms
     SET proposal_status = 'Modified', reviewed_by = v_conv.business_owner_id
   WHERE proposal_id = p_proposal_id AND proposal_status = 'Pending';

  INSERT INTO public.proposal_forms (
    conversation_id, supplier_id, proposed_price_per_kg, proposed_volume_tons,
    proposal_status, supersedes_proposal_id, submitted_by, is_ai_generated)
  VALUES (
    v_conv.conversation_id, v_conv.supplier_id, p_price, v_p.proposed_volume_tons,
    'Pending', p_proposal_id, v_conv.business_owner_id, TRUE)
  RETURNING proposal_id INTO v_new;

  INSERT INTO public.notifications (user_id, notification_type, message, related_entity_type, related_entity_id)
  VALUES (v_conv.supplier_id, 'Counteroffer',
          'NERC Copra Trading sent a counteroffer of ₱' || TO_CHAR(p_price, 'FM999,999,990.00') ||
            '/kg. Review it in the chat.',
          'conversations', v_conv.conversation_id);

  RETURN JSONB_BUILD_OBJECT('ok', TRUE, 'counter_proposal_id', v_new);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_ai_negotiation(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_ai_negotiation(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ai_counteroffer(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_negotiation(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_ai_negotiation(UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_counteroffer(UUID, NUMERIC) TO service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.proposal_forms
     WHERE is_ai_generated AND supersedes_proposal_id IS NOT NULL
     GROUP BY supersedes_proposal_id HAVING COUNT(*) > 1
  ) THEN
    RAISE WARNING 'Duplicate AI counteroffers already exist; uq_ai_counteroffer_per_proposal was NOT created. Find them with: SELECT supersedes_proposal_id, COUNT(*) FROM public.proposal_forms WHERE is_ai_generated AND supersedes_proposal_id IS NOT NULL GROUP BY 1 HAVING COUNT(*) > 1';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_counteroffer_per_proposal
      ON public.proposal_forms (supersedes_proposal_id)
      WHERE is_ai_generated AND supersedes_proposal_id IS NOT NULL;
  END IF;
END;
$$;

-- ── B. Contract signing ─────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.contract_signatures
     GROUP BY contract_id, signer_role HAVING COUNT(*) > 1
  ) THEN
    RAISE WARNING 'Duplicate contract signature rows already exist; uq_contract_signature_per_role was NOT created and no row was changed. List them with: SELECT contract_id, signer_role, COUNT(*) FROM public.contract_signatures GROUP BY 1, 2 HAVING COUNT(*) > 1';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS uq_contract_signature_per_role
      ON public.contract_signatures (contract_id, signer_role);
  END IF;
END;
$$;

-- Supplier signs: signature row + Pending -> Pending Owner Review in one
-- transaction, under a row lock. Repeated or concurrent requests get
-- {ok:false} and change nothing.
CREATE OR REPLACE FUNCTION public.record_supplier_signature(
  p_contract_id   UUID,
  p_signer_id     UUID,
  p_esign_file_id UUID,
  p_signed_at     TIMESTAMPTZ,
  p_hash          TEXT,
  p_ip            TEXT,
  p_user_agent    TEXT,
  p_image_url     TEXT,
  p_document_path TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_c public.contracts;
BEGIN
  SELECT * INTO v_c FROM public.contracts WHERE contract_id = p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_found'); END IF;
  IF v_c.supplier_id <> p_signer_id THEN RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_supplier'); END IF;
  IF v_c.status <> 'Pending' OR EXISTS (
       SELECT 1 FROM public.contract_signatures WHERE contract_id = p_contract_id AND signer_role = 'Supplier') THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_pending');
  END IF;
  IF v_c.contract_hash IS NULL OR v_c.contract_hash <> p_hash THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'hash_mismatch');
  END IF;

  INSERT INTO public.contract_signatures (
    contract_id, signer_id, signer_role, esignature_file_id, signature_order, signed_at,
    signature_hash, ip_address, user_agent, signature_image_url)
  VALUES (p_contract_id, p_signer_id, 'Supplier', p_esign_file_id, 1, p_signed_at,
          p_hash, p_ip, p_user_agent, p_image_url);

  UPDATE public.contracts
     SET status = 'Pending Owner Review',
         supplier_authorized_at = p_signed_at,
         signing_date = (p_signed_at AT TIME ZONE 'Asia/Manila')::DATE,
         contract_document_url = p_document_path
   WHERE contract_id = p_contract_id;

  RETURN JSONB_BUILD_OBJECT('ok', TRUE);
END;
$$;

-- Business Owner approves: signature row + Pending Owner Review -> Active, with
-- the activation date taken once from the Manila business date. The existing
-- trigger derives due_date = activation_date + 1 month + 1 day.
CREATE OR REPLACE FUNCTION public.record_owner_approval(
  p_contract_id   UUID,
  p_signer_id     UUID,
  p_esign_file_id UUID,
  p_signed_at     TIMESTAMPTZ,
  p_hash          TEXT,
  p_ip            TEXT,
  p_user_agent    TEXT,
  p_image_url     TEXT,
  p_document_path TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_c public.contracts;
BEGIN
  SELECT * INTO v_c FROM public.contracts WHERE contract_id = p_contract_id FOR UPDATE;
  IF NOT FOUND THEN RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_found'); END IF;
  IF v_c.business_owner_id <> p_signer_id THEN RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_owner'); END IF;
  IF v_c.status <> 'Pending Owner Review' OR EXISTS (
       SELECT 1 FROM public.contract_signatures WHERE contract_id = p_contract_id AND signer_role = 'Business Owner') THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_pending_review');
  END IF;
  IF v_c.bo_reviewed_at IS NULL THEN RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'not_reviewed'); END IF;
  IF v_c.contract_hash IS NULL OR v_c.contract_hash <> p_hash THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'reason', 'hash_mismatch');
  END IF;

  INSERT INTO public.contract_signatures (
    contract_id, signer_id, signer_role, esignature_file_id, signature_order, signed_at,
    signature_hash, ip_address, user_agent, signature_image_url)
  VALUES (p_contract_id, p_signer_id, 'Business Owner', p_esign_file_id, 2, p_signed_at,
          p_hash, p_ip, p_user_agent, p_image_url);

  UPDATE public.contracts
     SET status = 'Active',
         activation_date = (p_signed_at AT TIME ZONE 'Asia/Manila')::DATE,
         bo_signed_at = p_signed_at,
         contract_document_url = p_document_path
   WHERE contract_id = p_contract_id
   RETURNING * INTO v_c;

  RETURN JSONB_BUILD_OBJECT('ok', TRUE, 'activation_date', v_c.activation_date, 'due_date', v_c.due_date);
END;
$$;

REVOKE ALL ON FUNCTION public.record_supplier_signature(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_owner_approval(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_supplier_signature(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_owner_approval(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ── C. Business dates (Asia/Manila) ─────────────────────────────────────────
-- Functions that stamp or compare a date-only business value. Rewritten from
-- the live definitions (CURRENT_DATE is the UTC date, a day behind in Manila
-- between 00:00 and 08:00). Idempotent; fails loudly if a function is missing.
DO $$
DECLARE
  v_sig TEXT;
  v_oid REGPROCEDURE;
  v_def TEXT;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.accept_negotiation_and_create_contract(uuid,uuid)',
    'public.auto_breach_overdue_contracts()',
    'public.check_contract_deadlines()',
    'public.check_merge_eligibility()',
    'public.compute_supplier_rating(uuid)',
    'public.create_payment_receipt(uuid)',
    'public.finalize_successful_payment(uuid,text)'
  ] LOOP
    v_oid := to_regprocedure(v_sig);
    IF v_oid IS NULL THEN RAISE EXCEPTION 'Function % was not found', v_sig; END IF;
    v_def := pg_get_functiondef(v_oid);
    IF v_def LIKE '%manila_today()%' THEN CONTINUE; END IF;
    IF v_def !~* 'CURRENT_DATE' THEN RAISE EXCEPTION 'No CURRENT_DATE found in %', v_sig; END IF;
    EXECUTE REGEXP_REPLACE(v_def, 'CURRENT_DATE', 'public.manila_today()', 'gi');
  END LOOP;
END;
$$;

-- Weighed deliveries always take today's Manila date on the server, whatever
-- date was submitted. Applies to direct inserts by an active Weigher (Walk-in);
-- the contractual path passes the date explicitly below.
CREATE OR REPLACE FUNCTION public.force_delivery_date()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND public.has_active_role('Weigher') THEN
    NEW.delivery_date := public.manila_today();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS force_delivery_date ON public.deliveries;
CREATE TRIGGER force_delivery_date
  BEFORE INSERT ON public.deliveries
  FOR EACH ROW EXECUTE FUNCTION public.force_delivery_date();

CREATE OR REPLACE FUNCTION public.record_contractual_delivery(
  p_supplier_id       UUID,
  p_weigher_id        UUID,
  p_delivery_date     DATE,
  p_truck_plate       TEXT,
  p_gross_kg          NUMERIC,
  p_tare_kg           NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  PERFORM public.require_active_role('Weigher');

  IF p_weigher_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'A delivery can only be recorded as the signed-in weigher' USING ERRCODE = '42501';
  END IF;

  IF p_supplier_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = p_supplier_id AND r.role_name = 'Supplier' AND u.account_status = 'Active'
  ) THEN
    RETURN JSONB_BUILD_OBJECT('error', 'The selected supplier was not found or is not active.');
  END IF;

  IF p_gross_kg IS NULL OR p_tare_kg IS NULL THEN
    RETURN JSONB_BUILD_OBJECT('error', 'Gross and tare weights are required.');
  END IF;

  -- The submitted date is ignored: the delivery is recorded today (Manila).
  RETURN public._record_contractual_delivery_impl(
    p_supplier_id, v_uid, public.manila_today(), p_truck_plate, p_gross_kg, p_tare_kg);
END;
$$;

REVOKE ALL ON FUNCTION public.record_contractual_delivery(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_contractual_delivery(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC) TO authenticated, service_role;

-- ── D. Laboratory submission ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.failed_notifications (
  failed_id           UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id             UUID,
  notification_type   TEXT,
  message             TEXT,
  related_entity_type VARCHAR(50),
  related_entity_id   UUID,
  error               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at         TIMESTAMPTZ
);
ALTER TABLE public.failed_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.failed_notifications FROM anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.inventory_batches GROUP BY delivery_id HAVING COUNT(*) > 1) THEN
    RAISE WARNING 'Duplicate inventory batches already exist; uq_inventory_batch_per_delivery was NOT created and no row was changed. List them with: SELECT delivery_id, COUNT(*) FROM public.inventory_batches GROUP BY 1 HAVING COUNT(*) > 1';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_batch_per_delivery
      ON public.inventory_batches (delivery_id);
  END IF;
END;
$$;

-- Inspection, quality result, delivery status and (for accepted copra) the
-- inventory batch commit together or not at all. The assessment is computed here
-- from the PCA table, never taken from the client. Calling it again for an
-- already assessed delivery repairs a missing inventory batch or notification
-- without creating duplicates. A notification that cannot be created is
-- recorded in failed_notifications instead of undoing a valid assessment.
CREATE OR REPLACE FUNCTION public.submit_lab_assessment(p_delivery_id UUID, p_moisture NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid     UUID := auth.uid();
  v_d       public.deliveries;
  v_a       JSONB;
  v_q       public.quality_results;
  v_result  public.quality_result_enum;
  v_disc    NUMERIC;
  v_mc      NUMERIC;
  v_insp    UUID;
  v_net     NUMERIC;
  v_remarks TEXT;
  v_already BOOLEAN := FALSE;
  v_notif   TEXT := 'skipped';
  v_type    public.notification_type_enum;
  v_msg     TEXT;
  v_ref     TEXT;
BEGIN
  PERFORM public.require_active_role('Laboratory Staff');

  SELECT * INTO v_d FROM public.deliveries WHERE delivery_id = p_delivery_id FOR UPDATE;
  IF NOT FOUND OR v_d.delivery_source <> 'Contract-based' THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'error', 'Delivery not found.');
  END IF;

  IF v_d.delivery_status IN ('Accepted', 'Rejected') THEN
    SELECT * INTO v_q FROM public.quality_results
     WHERE delivery_id = p_delivery_id ORDER BY evaluated_at DESC, quality_id DESC LIMIT 1;
    IF NOT FOUND THEN
      RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'error', 'This delivery was already processed.');
    END IF;
    SELECT moisture_content_pct INTO v_mc FROM public.laboratory_inspections WHERE inspection_id = v_q.inspection_id;
    v_result  := v_q.result;
    v_disc    := COALESCE((REGEXP_MATCH(COALESCE(v_q.remarks, ''), 'Deduction:\s*([0-9]+(?:\.[0-9]+)?)\s*%'))[1]::NUMERIC, 0);
    v_already := TRUE;
  ELSIF v_d.delivery_status <> 'Weighed' THEN
    RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'error', 'This delivery is not waiting for a laboratory assessment.');
  ELSE
    v_a := public._assess_moisture(p_moisture);
    IF NOT (v_a->>'ok')::BOOLEAN THEN
      RETURN JSONB_BUILD_OBJECT('ok', FALSE, 'error', v_a->>'error');
    END IF;
    v_result := (v_a->>'result')::public.quality_result_enum;
    v_disc   := COALESCE((v_a->>'discount_value')::NUMERIC, 0);
    v_mc     := p_moisture;
    v_remarks := CASE WHEN v_result = 'Rejected'
      THEN 'Moisture content ' || TRIM_SCALE(v_mc)::TEXT || 'cc exceeds 20.2cc. Automatic rejection.'
      ELSE 'Moisture content ' || TRIM_SCALE(v_mc)::TEXT || 'cc. Deduction: ' || TRIM_SCALE(v_disc)::TEXT || '%.' END;

    INSERT INTO public.laboratory_inspections (delivery_id, lab_staff_id, moisture_content_pct)
    VALUES (p_delivery_id, v_uid, v_mc) RETURNING inspection_id INTO v_insp;
    INSERT INTO public.quality_results (delivery_id, inspection_id, result, remarks)
    VALUES (p_delivery_id, v_insp, v_result, v_remarks);
    UPDATE public.deliveries
       SET delivery_status = v_result::TEXT::public.delivery_status_enum, lab_staff_id = v_uid
     WHERE delivery_id = p_delivery_id;
  END IF;

  SELECT net_weight_kg INTO v_net FROM public.weighing_records
   WHERE delivery_id = p_delivery_id ORDER BY weighed_at DESC LIMIT 1;

  -- Critical: accepted copra must reach inventory (final weight, after the
  -- moisture deduction). Any failure here rolls the whole assessment back.
  IF v_result = 'Accepted' AND NOT EXISTS (SELECT 1 FROM public.inventory_batches WHERE delivery_id = p_delivery_id) THEN
    IF v_net IS NULL THEN
      RAISE EXCEPTION 'This delivery has no weighing record, so it cannot be added to inventory' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.inventory_batches (delivery_id, source_type, batch_status, weight_kg, recorded_date)
    VALUES (p_delivery_id, 'Contractual', 'Resecada', v_net * (1 - v_disc / 100), v_d.delivery_date);
  END IF;

  -- Non-critical: the supplier notification, created once.
  IF v_d.supplier_id IS NOT NULL THEN
    v_type := CASE WHEN v_result = 'Accepted' THEN 'Delivery Accepted' ELSE 'Delivery Rejected' END;
    IF EXISTS (SELECT 1 FROM public.notifications
                WHERE related_entity_type = 'deliveries' AND related_entity_id = p_delivery_id AND notification_type = v_type) THEN
      v_notif := 'exists';
    ELSE
      SELECT STRING_AGG(DISTINCT c.contract_number, ', ') INTO v_ref
        FROM public.delivery_allocations da JOIN public.contracts c ON c.contract_id = da.contract_id
       WHERE da.delivery_id = p_delivery_id;
      IF v_ref IS NULL AND v_d.contract_id IS NOT NULL THEN
        SELECT contract_number INTO v_ref FROM public.contracts WHERE contract_id = v_d.contract_id;
      END IF;
      v_msg := CASE WHEN v_result = 'Accepted'
        THEN 'Your delivery' || COALESCE(' under ' || v_ref, '') || ' (' ||
             TO_CHAR(COALESCE(v_net, 0), 'FM999,999,999,990.00') || ' kg net) has been accepted. Moisture: ' ||
             TRIM_SCALE(v_mc)::TEXT || 'cc.'
        ELSE 'Your delivery' || COALESCE(' under ' || v_ref, '') ||
             ' has been rejected. Moisture content ' || TRIM_SCALE(v_mc)::TEXT || 'cc exceeds 20.2cc.' END;
      BEGIN
        INSERT INTO public.notifications (user_id, notification_type, message, related_entity_type, related_entity_id)
        VALUES (v_d.supplier_id, v_type, v_msg, 'deliveries', p_delivery_id);
        v_notif := 'sent';
      EXCEPTION WHEN OTHERS THEN
        v_notif := 'failed';
        INSERT INTO public.failed_notifications (user_id, notification_type, message, related_entity_type, related_entity_id, error)
        VALUES (v_d.supplier_id, v_type::TEXT, v_msg, 'deliveries', p_delivery_id, SQLERRM);
      END;
    END IF;
  END IF;

  RETURN JSONB_BUILD_OBJECT(
    'ok', TRUE, 'result', v_result, 'moisture', v_mc, 'discount_value', v_disc,
    'already_processed', v_already, 'notification', v_notif);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_lab_assessment(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_lab_assessment(UUID, NUMERIC) TO authenticated, service_role;

-- ── E. Server-side rate limiting for unauthenticated endpoints ─────────────
CREATE TABLE IF NOT EXISTS public.public_rate_limits (
  rate_key     TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (rate_key, window_start)
);
CREATE INDEX IF NOT EXISTS idx_public_rate_limits_window ON public.public_rate_limits (window_start);
ALTER TABLE public.public_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_rate_limits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_public_rate_limit(p_key TEXT, p_limit INTEGER, p_window_seconds INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start TIMESTAMPTZ;
  v_hits  INTEGER;
BEGIN
  IF p_key IS NULL OR p_limit < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid rate limit arguments' USING ERRCODE = '22023';
  END IF;
  v_start := TO_TIMESTAMP(FLOOR(EXTRACT(EPOCH FROM now()) / p_window_seconds) * p_window_seconds);
  INSERT INTO public.public_rate_limits (rate_key, window_start, hits)
  VALUES (p_key, v_start, 1)
  ON CONFLICT (rate_key, window_start) DO UPDATE SET hits = public.public_rate_limits.hits + 1
  RETURNING hits INTO v_hits;
  DELETE FROM public.public_rate_limits WHERE window_start < now() - INTERVAL '2 days';
  RETURN JSONB_BUILD_OBJECT(
    'allowed', v_hits <= p_limit,
    'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_start + MAKE_INTERVAL(secs => p_window_seconds) - now())))::INTEGER));
END;
$$;
REVOKE ALL ON FUNCTION public.consume_public_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_public_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;
