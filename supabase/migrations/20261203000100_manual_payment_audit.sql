-- Manual ("Mark as Paid") payment traceability and audit trail.
--
-- Covers contractual payment batches (public.payments) and Walk-in deliveries
-- (public.deliveries.walkin_paid_*) paid outside Xendit. Additive and
-- backward compatible: existing payments, amounts, statuses and the Xendit
-- release flow are untouched.
--
--  1. audit_logs gains structured, nullable columns and becomes append-only.
--  2. payment_manual_records stores the method-specific details of each
--     manual payment (one per payment batch / Walk-in delivery).
--  3. record_manual_payment() is the single atomic, validated entry point.
--  4. Triggers stop clients from changing payment status fields directly.
--  5. Private 'payment-proofs' bucket (Business Owner only).
--  6. supplier_manual_payments view: the supplier-safe subset.

-- ── 1. audit_logs: structured columns + immutability ────────────────────────
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS action_type         TEXT,
  ADD COLUMN IF NOT EXISTS payment_id          UUID,
  ADD COLUMN IF NOT EXISTS payment_batch_id    UUID,
  ADD COLUMN IF NOT EXISTS supplier_id         UUID,
  ADD COLUMN IF NOT EXISTS delivery_ids        UUID[],
  ADD COLUMN IF NOT EXISTS user_role           TEXT,
  ADD COLUMN IF NOT EXISTS actual_payment_date DATE,
  ADD COLUMN IF NOT EXISTS payment_method      TEXT,
  ADD COLUMN IF NOT EXISTS amount_paid         NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS previous_status     TEXT,
  ADD COLUMN IF NOT EXISTS new_status          TEXT,
  ADD COLUMN IF NOT EXISTS payment_source      TEXT,
  ADD COLUMN IF NOT EXISTS reference_number    TEXT,
  ADD COLUMN IF NOT EXISTS details             JSONB,
  ADD COLUMN IF NOT EXISTS proof_path          TEXT,
  ADD COLUMN IF NOT EXISTS remarks             TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_payment ON public.audit_logs (payment_id) WHERE payment_id IS NOT NULL;

-- Append-only. The single exception is the ON DELETE SET NULL that clears
-- user_id when a user is deleted (it runs inside an RI trigger, depth > 1).
CREATE OR REPLACE FUNCTION public.audit_logs_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 1
     AND OLD.user_id IS NOT NULL
     AND NEW.user_id IS NULL
     AND (to_jsonb(NEW) - 'user_id') = (to_jsonb(OLD) - 'user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_logs is append-only: % is not permitted', TG_OP USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_no_update_delete ON public.audit_logs;
CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.audit_logs_append_only();

DROP TRIGGER IF EXISTS audit_logs_no_truncate ON public.audit_logs;
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_logs_append_only();

-- RLS already exposes only a Business Owner SELECT policy; also remove the
-- table privileges so direct client writes fail even before RLS.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM anon, authenticated;

-- ── 2. Helpers ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._norm_ref(p TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$ SELECT UPPER(REGEXP_REPLACE(BTRIM(COALESCE(p, '')), '\s+', ' ', 'g')) $$;

CREATE OR REPLACE FUNCTION public._try_date(p TEXT)
RETURNS DATE
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p IS NULL OR p !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN NULL; END IF;
  RETURN p::DATE;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

-- ── 3. payment_manual_records ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payment_manual_records (
  record_id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  payment_id           UUID REFERENCES public.payments(payment_id)     ON DELETE CASCADE,
  delivery_id          UUID REFERENCES public.deliveries(delivery_id)  ON DELETE CASCADE,
  payment_method       TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Cheque', 'Bank Transfer')),
  actual_payment_date  DATE NOT NULL,
  amount_paid          NUMERIC(14,2) NOT NULL,
  supplier_name        TEXT,
  -- Cash: receipt/voucher no. Cheque: cheque no. Bank Transfer: transaction ref.
  reference_number     TEXT,
  received_by          TEXT,
  issuing_bank         TEXT,
  payee_name           TEXT,
  cheque_date          DATE,
  sending_bank         TEXT,
  receiving_bank       TEXT,
  account_holder       TEXT,
  account_last4        CHAR(4) CHECK (account_last4 IS NULL OR account_last4 ~ '^[0-9]{4}$'),
  remarks              TEXT,
  proof_path           TEXT,
  proof_mime           TEXT,
  proof_size_bytes     BIGINT,
  duplicate_override   BOOLEAN NOT NULL DEFAULT FALSE,
  override_justification TEXT,
  conflicting_reference JSONB,
  recorded_by          UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
  recorded_by_role     TEXT,
  recorded_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payment_manual_records_one_target CHECK (num_nonnulls(payment_id, delivery_id) = 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_manual_record_payment  ON public.payment_manual_records (payment_id)  WHERE payment_id  IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_manual_record_delivery ON public.payment_manual_records (delivery_id) WHERE delivery_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_manual_record_dup_ref
  ON public.payment_manual_records (payment_method, public._norm_ref(reference_number));

ALTER TABLE public.payment_manual_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_manual_records_select_bo ON public.payment_manual_records;
CREATE POLICY payment_manual_records_select_bo ON public.payment_manual_records
  FOR SELECT USING (COALESCE(public.get_my_role(), '') = 'Business Owner');

REVOKE ALL ON public.payment_manual_records FROM anon, authenticated;
GRANT SELECT ON public.payment_manual_records TO authenticated;

-- Supplier-safe subset: own payments only, no proof, remarks, recorder or
-- override information.
CREATE OR REPLACE VIEW public.supplier_manual_payments
  WITH (security_barrier = true) AS
SELECT r.payment_id, r.payment_method, r.actual_payment_date, r.recorded_at,
       r.reference_number, r.received_by, r.issuing_bank, r.payee_name, r.cheque_date,
       r.sending_bank, r.receiving_bank, r.account_holder, r.account_last4, r.amount_paid
FROM   public.payment_manual_records r
JOIN   public.payments p ON p.payment_id = r.payment_id
WHERE  p.supplier_id = auth.uid();

REVOKE ALL ON public.supplier_manual_payments FROM anon, authenticated;
GRANT SELECT ON public.supplier_manual_payments TO authenticated;

-- ── 4. Private proof-of-payment bucket (Business Owner only) ────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-proofs', 'payment-proofs', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

-- Objects are write-once: no UPDATE/DELETE policy exists for anyone.
DROP POLICY IF EXISTS payment_proofs_insert_bo ON storage.objects;
CREATE POLICY payment_proofs_insert_bo ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND COALESCE(public.get_my_role(), '') = 'Business Owner'
    AND (
      EXISTS (SELECT 1 FROM public.payments   p WHERE p.payment_id::text  = (storage.foldername(name))[1])
      OR EXISTS (SELECT 1 FROM public.deliveries d WHERE d.delivery_id::text = (storage.foldername(name))[1])
    )
  );

DROP POLICY IF EXISTS payment_proofs_select_bo ON storage.objects;
CREATE POLICY payment_proofs_select_bo ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'payment-proofs' AND COALESCE(public.get_my_role(), '') = 'Business Owner');

-- ── 5. record_manual_payment ────────────────────────────────────────────────
-- Exactly one of p_payment_id (contractual batch) / p_delivery_id (Walk-in).
-- Returns {status:'duplicate_warning', conflict} without writing anything when
-- a cheque number / bank reference looks duplicated and no justification was
-- supplied; otherwise records everything atomically.
CREATE OR REPLACE FUNCTION public.record_manual_payment(
  p_payment_id             UUID,
  p_delivery_id            UUID,
  p_method                 TEXT,
  p_details                JSONB,
  p_proof_path             TEXT DEFAULT NULL,
  p_override_justification TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role         TEXT := COALESCE(public.get_my_role(), '');
  v_today        DATE := (now() AT TIME ZONE 'Asia/Manila')::DATE;
  v_d            JSONB := COALESCE(p_details, '{}'::JSONB);
  v_walkin       BOOLEAN := p_delivery_id IS NOT NULL;
  v_payment      public.payments;
  v_delivery     public.deliveries;
  v_amount       NUMERIC(14,2);
  v_supplier_id  UUID;
  v_supplier     TEXT;
  v_actual       DATE;
  v_ref          TEXT;
  v_received_by  TEXT := NULLIF(BTRIM(v_d->>'received_by'), '');
  v_remarks      TEXT := NULLIF(BTRIM(v_d->>'remarks'), '');
  v_issuing_bank TEXT := NULLIF(BTRIM(v_d->>'issuing_bank'), '');
  v_payee        TEXT := NULLIF(BTRIM(v_d->>'payee_name'), '');
  v_cheque_date  DATE;
  v_sending      TEXT := NULLIF(BTRIM(v_d->>'sending_bank'), '');
  v_receiving    TEXT := NULLIF(BTRIM(v_d->>'receiving_bank'), '');
  v_holder       TEXT := NULLIF(BTRIM(v_d->>'account_holder'), '');
  v_last4        TEXT := NULLIF(BTRIM(v_d->>'account_last4'), '');
  v_meta         JSONB;
  v_proof_mime   TEXT;
  v_proof_size   BIGINT;
  v_conflict     JSONB;
  v_just         TEXT := NULLIF(BTRIM(COALESCE(p_override_justification, '')), '');
  v_delivery_ids UUID[];
  v_lines        JSONB;
  v_prev_status  TEXT;
  v_receipt      TEXT;
  v_record_id    UUID;
  v_audit_id     UUID;
  v_target       UUID := COALESCE(p_payment_id, p_delivery_id);
BEGIN
  IF auth.uid() IS NULL OR v_role <> 'Business Owner' THEN
    RAISE EXCEPTION 'Only the Business Owner can record a manual payment' USING ERRCODE = '42501';
  END IF;

  IF num_nonnulls(p_payment_id, p_delivery_id) <> 1 THEN
    RAISE EXCEPTION 'Specify exactly one payment batch or Walk-in delivery' USING ERRCODE = '22023';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('Cash', 'Cheque', 'Bank Transfer') THEN
    RAISE EXCEPTION 'Unsupported payment method' USING ERRCODE = '22023';
  END IF;

  -- ── Method-specific validation ──────────────────────────────────────────
  IF v_received_by IS NOT NULL AND LENGTH(v_received_by) > 150 THEN
    RAISE EXCEPTION 'Received By is too long' USING ERRCODE = '22023';
  END IF;
  IF v_remarks IS NOT NULL AND LENGTH(v_remarks) > 1000 THEN
    RAISE EXCEPTION 'Remarks are too long (max 1000 characters)' USING ERRCODE = '22023';
  END IF;

  IF p_method = 'Cash' THEN
    v_actual := public._try_date(v_d->>'payment_date');
    v_ref    := NULLIF(BTRIM(v_d->>'receipt_number'), '');
    IF v_actual IS NULL THEN RAISE EXCEPTION 'Payment date is required' USING ERRCODE = '22023'; END IF;
    IF v_actual > v_today THEN RAISE EXCEPTION 'Payment date cannot be in the future' USING ERRCODE = '22023'; END IF;
    IF v_received_by IS NULL THEN RAISE EXCEPTION 'Received By is required' USING ERRCODE = '22023'; END IF;

  ELSIF p_method = 'Cheque' THEN
    v_ref         := NULLIF(BTRIM(v_d->>'cheque_number'), '');
    v_actual      := public._try_date(v_d->>'release_date');
    v_cheque_date := public._try_date(v_d->>'cheque_date');
    IF v_ref IS NULL OR v_ref !~ '^[A-Za-z0-9-]{4,30}$' THEN
      RAISE EXCEPTION 'A valid cheque number is required (4–30 letters, digits or hyphens)' USING ERRCODE = '22023';
    END IF;
    IF v_issuing_bank IS NULL THEN RAISE EXCEPTION 'Issuing bank is required' USING ERRCODE = '22023'; END IF;
    IF v_payee IS NULL THEN RAISE EXCEPTION 'Payee name is required' USING ERRCODE = '22023'; END IF;
    IF v_cheque_date IS NULL THEN RAISE EXCEPTION 'Cheque date is required' USING ERRCODE = '22023'; END IF;
    IF v_actual IS NULL THEN RAISE EXCEPTION 'Date released is required' USING ERRCODE = '22023'; END IF;
    IF v_actual > v_today THEN RAISE EXCEPTION 'Date released cannot be in the future' USING ERRCODE = '22023'; END IF;
    IF v_received_by IS NULL THEN RAISE EXCEPTION 'Received By is required' USING ERRCODE = '22023'; END IF;
    IF LENGTH(v_issuing_bank) > 120 OR LENGTH(v_payee) > 200 THEN
      RAISE EXCEPTION 'A cheque field is too long' USING ERRCODE = '22023';
    END IF;

  ELSE -- Bank Transfer
    v_ref    := NULLIF(BTRIM(v_d->>'reference'), '');
    v_actual := public._try_date(v_d->>'transfer_date');
    IF v_ref IS NULL THEN RAISE EXCEPTION 'Transaction reference number is required' USING ERRCODE = '22023'; END IF;
    IF v_sending   IS NULL THEN RAISE EXCEPTION 'Sending bank is required' USING ERRCODE = '22023'; END IF;
    IF v_receiving IS NULL THEN RAISE EXCEPTION 'Receiving bank is required' USING ERRCODE = '22023'; END IF;
    IF v_holder    IS NULL THEN RAISE EXCEPTION 'Account holder name is required' USING ERRCODE = '22023'; END IF;
    IF v_last4 IS NULL OR v_last4 !~ '^[0-9]{4}$' THEN
      RAISE EXCEPTION 'Enter exactly the last 4 digits of the destination account number' USING ERRCODE = '22023';
    END IF;
    IF v_actual IS NULL THEN RAISE EXCEPTION 'Transfer date is required' USING ERRCODE = '22023'; END IF;
    IF v_actual > v_today THEN RAISE EXCEPTION 'Transfer date cannot be in the future' USING ERRCODE = '22023'; END IF;
    IF p_proof_path IS NULL THEN RAISE EXCEPTION 'Proof of transfer is required' USING ERRCODE = '22023'; END IF;
    IF LENGTH(v_sending) > 120 OR LENGTH(v_receiving) > 120 OR LENGTH(v_holder) > 200 THEN
      RAISE EXCEPTION 'A bank transfer field is too long' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_ref IS NOT NULL AND LENGTH(v_ref) > 100 THEN
    RAISE EXCEPTION 'Reference is too long' USING ERRCODE = '22023';
  END IF;

  -- ── Lock the target and block double payment ────────────────────────────
  IF NOT v_walkin THEN
    SELECT * INTO v_payment FROM public.payments WHERE payment_id = p_payment_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
    IF v_payment.payment_status = 'Released' THEN
      RAISE EXCEPTION 'This payment has already been paid' USING ERRCODE = '22023';
    END IF;
    IF v_payment.payment_status = 'Processing' THEN
      RAISE EXCEPTION 'A Xendit disbursement is in progress for this payment' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.payment_manual_records WHERE payment_id = p_payment_id) THEN
      RAISE EXCEPTION 'This payment has already been recorded' USING ERRCODE = '22023';
    END IF;
    v_amount      := v_payment.total_amount;
    v_supplier_id := v_payment.supplier_id;
    v_prev_status := v_payment.payment_status::TEXT;
    SELECT NULLIF(BTRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '')
      INTO v_supplier FROM public.users WHERE user_id = v_supplier_id;
    SELECT ARRAY_AGG(DISTINCT delivery_id),
           COALESCE(JSONB_AGG(JSONB_BUILD_OBJECT(
             'delivery_id', delivery_id, 'price_type', price_type,
             'price_per_kg_used', price_per_kg_used, 'final_weight_kg', final_weight_kg,
             'line_amount', line_amount)), '[]'::JSONB)
      INTO v_delivery_ids, v_lines
      FROM public.payment_details WHERE payment_id = p_payment_id;
  ELSE
    SELECT * INTO v_delivery FROM public.deliveries
     WHERE delivery_id = p_delivery_id AND delivery_source = 'Walkin' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Walk-in delivery not found' USING ERRCODE = 'P0002'; END IF;
    IF v_delivery.delivery_status <> 'Accepted' THEN
      RAISE EXCEPTION 'Only accepted Walk-in deliveries can be paid' USING ERRCODE = '22023';
    END IF;
    IF v_delivery.walkin_paid_at IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.payment_manual_records WHERE delivery_id = p_delivery_id) THEN
      RAISE EXCEPTION 'This Walk-in delivery has already been paid' USING ERRCODE = '22023';
    END IF;
    v_amount := v_delivery.walkin_amount_paid;
    IF v_amount IS NULL THEN
      SELECT ROUND(wr.net_weight_kg * COALESCE(v_delivery.walkin_spot_price_kg,
                                               (SELECT price_per_kg FROM public.spot_price LIMIT 1)), 2)
        INTO v_amount FROM public.weighing_records wr WHERE wr.delivery_id = p_delivery_id LIMIT 1;
    END IF;
    IF v_amount IS NULL OR v_amount <= 0 THEN
      RAISE EXCEPTION 'The payable amount for this delivery could not be determined' USING ERRCODE = '22023';
    END IF;
    v_supplier_id  := v_delivery.walkin_supplier_id;
    v_prev_status  := 'Unpaid';
    v_delivery_ids := ARRAY[p_delivery_id];
    v_lines        := '[]'::JSONB;
    -- Walk-in sellers are not user accounts; they live in walkin_suppliers.
    SELECT NULLIF(BTRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '')
      INTO v_supplier FROM public.walkin_suppliers WHERE walkin_supplier_id = v_supplier_id;
  END IF;

  -- ── Proof of payment (uploaded beforehand to the private bucket) ────────
  IF p_proof_path IS NOT NULL THEN
    IF p_proof_path !~ ('^' || v_target::TEXT || '/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp|pdf)$') THEN
      RAISE EXCEPTION 'Invalid proof of payment attachment' USING ERRCODE = '22023';
    END IF;
    SELECT metadata INTO v_meta FROM storage.objects
     WHERE bucket_id = 'payment-proofs' AND name = p_proof_path;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The proof of payment upload could not be found' USING ERRCODE = '22023';
    END IF;
    v_proof_mime := v_meta->>'mimetype';
    v_proof_size := NULLIF(v_meta->>'size', '')::BIGINT;
  END IF;

  -- ── Duplicate cheque number / bank reference (overridable warning) ──────
  IF p_method IN ('Cheque', 'Bank Transfer') THEN
    SELECT JSONB_BUILD_OBJECT(
             'payment_method', r.payment_method, 'reference_number', r.reference_number,
             'bank', COALESCE(r.issuing_bank, r.sending_bank),
             'actual_payment_date', r.actual_payment_date, 'amount_paid', r.amount_paid,
             'supplier_name', r.supplier_name, 'payment_id', r.payment_id,
             'delivery_id', r.delivery_id, 'record_id', r.record_id)
      INTO v_conflict
      FROM public.payment_manual_records r
     WHERE r.payment_method = p_method
       AND public._norm_ref(r.reference_number) = public._norm_ref(v_ref)
       AND public._norm_ref(COALESCE(r.issuing_bank, r.sending_bank))
           = public._norm_ref(CASE WHEN p_method = 'Cheque' THEN v_issuing_bank ELSE v_sending END)
     LIMIT 1;

    IF v_conflict IS NULL THEN
      -- Legacy manual payments recorded before bank details were captured.
      SELECT JSONB_BUILD_OBJECT(
               'payment_method', p.payment_method, 'reference_number', p.reference_number,
               'bank', NULL, 'actual_payment_date', p.payment_date,
               'amount_paid', p.total_amount, 'payment_id', p.payment_id)
        INTO v_conflict
        FROM public.payments p
       WHERE p.paid_manually
         AND p.payment_method::TEXT = p_method
         AND public._norm_ref(p.reference_number) = public._norm_ref(v_ref)
         AND NOT EXISTS (SELECT 1 FROM public.payment_manual_records r WHERE r.payment_id = p.payment_id)
       LIMIT 1;
    END IF;

    IF v_conflict IS NOT NULL THEN
      IF v_just IS NULL THEN
        RETURN JSONB_BUILD_OBJECT('status', 'duplicate_warning', 'conflict', v_conflict);
      END IF;
      IF LENGTH(v_just) < 10 THEN
        RAISE EXCEPTION 'Enter a justification of at least 10 characters to proceed with a possible duplicate'
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  -- ── Writes (one transaction) ────────────────────────────────────────────
  IF NOT v_walkin THEN
    v_receipt := public.create_payment_receipt(p_payment_id);
    UPDATE public.payments
       SET payment_status   = 'Released',
           payment_method   = p_method::public.payment_method_enum,
           reference_number = v_ref,
           payment_date     = v_actual,
           paid_manually    = TRUE,
           paid_by          = auth.uid()
     WHERE payment_id = p_payment_id;

    INSERT INTO public.notifications
      (user_id, notification_type, message, related_entity_type, related_entity_id)
    VALUES (
      v_supplier_id, 'Payment Released',
      'Payment of ₱' || TO_CHAR(v_amount, 'FM999,999,999,990.00') || ' has been recorded as paid via ' || p_method ||
        CASE WHEN p_method = 'Cheque'
             THEN ' (cheque released; this does not confirm the cheque has cleared)' ELSE '' END ||
        COALESCE('. Reference: ' || v_ref, '.'),
      'payments', p_payment_id);
  ELSE
    UPDATE public.deliveries
       SET walkin_paid_at     = now(),
           walkin_paid_by     = auth.uid(),
           walkin_amount_paid = COALESCE(walkin_amount_paid, v_amount)
     WHERE delivery_id = p_delivery_id;
  END IF;

  INSERT INTO public.payment_manual_records (
    payment_id, delivery_id, payment_method, actual_payment_date, amount_paid, supplier_name,
    reference_number, received_by, issuing_bank, payee_name, cheque_date,
    sending_bank, receiving_bank, account_holder, account_last4, remarks,
    proof_path, proof_mime, proof_size_bytes,
    duplicate_override, override_justification, conflicting_reference,
    recorded_by, recorded_by_role)
  VALUES (
    p_payment_id, p_delivery_id, p_method, v_actual, v_amount, v_supplier,
    v_ref, v_received_by, v_issuing_bank, v_payee, v_cheque_date,
    v_sending, v_receiving, v_holder, v_last4, v_remarks,
    p_proof_path, v_proof_mime, v_proof_size,
    v_conflict IS NOT NULL, CASE WHEN v_conflict IS NOT NULL THEN v_just END, v_conflict,
    auth.uid(), v_role)
  RETURNING record_id INTO v_record_id;

  INSERT INTO public.audit_logs (
    user_id, action, entity_type, entity_id,
    action_type, payment_id, payment_batch_id, supplier_id, delivery_ids, user_role,
    actual_payment_date, payment_method, amount_paid, previous_status, new_status,
    payment_source, reference_number, proof_path, remarks, details)
  VALUES (
    auth.uid(),
    'Manual payment recorded (' || p_method || ')',
    CASE WHEN v_walkin THEN 'deliveries' ELSE 'payments' END,
    v_target,
    'MANUAL_PAYMENT_RECORDED', p_payment_id, p_payment_id, v_supplier_id, v_delivery_ids, v_role,
    v_actual, p_method, v_amount, v_prev_status, CASE WHEN v_walkin THEN 'Paid' ELSE 'Released' END,
    'Manual/External', v_ref, p_proof_path, v_remarks,
    JSONB_STRIP_NULLS(JSONB_BUILD_OBJECT(
      'record_id', v_record_id,
      'payment_type', CASE WHEN v_walkin THEN 'Walk-in' ELSE 'Contractual' END,
      'supplier_name', v_supplier,
      'amount_snapshot', v_amount,
      'line_items', v_lines,
      'received_by', v_received_by,
      'issuing_bank', v_issuing_bank,
      'payee_name', v_payee,
      'cheque_date', v_cheque_date,
      'sending_bank', v_sending,
      'receiving_bank', v_receiving,
      'account_holder', v_holder,
      'account_last4', v_last4,
      'receipt_number', v_receipt,
      'proof', CASE WHEN p_proof_path IS NOT NULL
                    THEN JSONB_BUILD_OBJECT('path', p_proof_path, 'mime', v_proof_mime, 'size_bytes', v_proof_size) END,
      'duplicate_override', CASE WHEN v_conflict IS NOT NULL
                    THEN JSONB_BUILD_OBJECT('justification', v_just, 'conflicting_reference', v_conflict) END)))
  RETURNING audit_id INTO v_audit_id;

  RETURN JSONB_BUILD_OBJECT(
    'status',           'recorded',
    'record_id',        v_record_id,
    'audit_id',         v_audit_id,
    'receipt_number',   v_receipt,
    'reference_number', v_ref,
    'payment_method',   p_method);
END;
$$;

REVOKE ALL ON FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT) TO authenticated;

-- The previous three-argument function cannot satisfy the new validation and
-- audit requirements, so it is no longer callable by clients.
REVOKE ALL ON FUNCTION public.mark_payment_paid_manually(UUID, TEXT, TEXT) FROM authenticated;

-- ── 6. Block direct client changes to payment status fields ─────────────────
-- Edge Functions run as service_role and SECURITY DEFINER RPCs run as their
-- owner, so neither is affected. PostgREST requests from the browser run as
-- 'authenticated' / 'anon' and are rejected.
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
       OR NEW.reference_number IS NOT NULL OR NEW.payment_date IS NOT NULL THEN
      RAISE EXCEPTION 'Payment status fields cannot be set directly' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.payment_status, NEW.payment_method, NEW.reference_number, NEW.payment_date,
      NEW.paid_manually, NEW.paid_by, NEW.total_amount, NEW.supplier_id)
     IS DISTINCT FROM
     (OLD.payment_status, OLD.payment_method, OLD.reference_number, OLD.payment_date,
      OLD.paid_manually, OLD.paid_by, OLD.total_amount, OLD.supplier_id) THEN
    RAISE EXCEPTION 'Payment status fields can only be changed through authorized payment operations'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_payment_fields ON public.payments;
CREATE TRIGGER guard_payment_fields
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_fields();

CREATE OR REPLACE FUNCTION public.guard_walkin_paid_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.walkin_paid_at IS NOT NULL OR NEW.walkin_paid_by IS NOT NULL THEN
      RAISE EXCEPTION 'Walk-in payment fields cannot be set directly' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.walkin_paid_at, NEW.walkin_paid_by) IS DISTINCT FROM (OLD.walkin_paid_at, OLD.walkin_paid_by) THEN
    RAISE EXCEPTION 'Walk-in payment fields can only be changed through authorized payment operations'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_walkin_paid_fields ON public.deliveries;
CREATE TRIGGER guard_walkin_paid_fields
  BEFORE INSERT OR UPDATE ON public.deliveries
  FOR EACH ROW EXECUTE FUNCTION public.guard_walkin_paid_fields();
