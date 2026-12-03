-- Payment direction clarity for manual ("Mark as Paid") payments.
--
-- The Business Owner (NERC Copra Trading) is always the PAYER; the supplier
-- (or Walk-in seller) is the PAYEE/recipient. This adds a server-captured
-- payer snapshot to the record, the audit trail and the supplier-safe view.
-- Additive: record_manual_payment() keeps its signature and all validation,
-- duplicate, atomicity and security behavior from migration 100.

ALTER TABLE public.payment_manual_records
  ADD COLUMN IF NOT EXISTS payer_name TEXT;

-- Columns are only appended, as required by CREATE OR REPLACE VIEW.
CREATE OR REPLACE VIEW public.supplier_manual_payments
  WITH (security_barrier = true) AS
SELECT r.payment_id, r.payment_method, r.actual_payment_date, r.recorded_at,
       r.reference_number, r.received_by, r.issuing_bank, r.payee_name, r.cheque_date,
       r.sending_bank, r.receiving_bank, r.account_holder, r.account_last4, r.amount_paid,
       r.payer_name
FROM   public.payment_manual_records r
JOIN   public.payments p ON p.payment_id = r.payment_id
WHERE  p.supplier_id = auth.uid();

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
  v_payer        TEXT;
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

  -- The payer is always the authenticated Business Owner (never user input).
  SELECT NULLIF(BTRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '')
    INTO v_payer FROM public.users WHERE user_id = auth.uid();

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
    IF v_holder    IS NULL THEN RAISE EXCEPTION 'Recipient account holder name is required' USING ERRCODE = '22023'; END IF;
    IF v_last4 IS NULL OR v_last4 !~ '^[0-9]{4}$' THEN
      RAISE EXCEPTION 'Enter exactly the last 4 digits of the recipient account number' USING ERRCODE = '22023';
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
      'NERC Copra Trading has recorded a payment of ₱' || TO_CHAR(v_amount, 'FM999,999,999,990.00') ||
        ' to you via ' || p_method ||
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
    payer_name, reference_number, received_by, issuing_bank, payee_name, cheque_date,
    sending_bank, receiving_bank, account_holder, account_last4, remarks,
    proof_path, proof_mime, proof_size_bytes,
    duplicate_override, override_justification, conflicting_reference,
    recorded_by, recorded_by_role)
  VALUES (
    p_payment_id, p_delivery_id, p_method, v_actual, v_amount, v_supplier,
    v_payer, v_ref, v_received_by, v_issuing_bank, v_payee, v_cheque_date,
    v_sending, v_receiving, v_holder, v_last4, v_remarks,
    p_proof_path, v_proof_mime, v_proof_size,
    v_conflict IS NOT NULL, CASE WHEN v_conflict IS NOT NULL THEN v_just END, v_conflict,
    auth.uid(), v_role)
  RETURNING record_id INTO v_record_id;

  -- user_id = the authenticated Business Owner who recorded (and is the payer
  -- of) this payment; supplier_id = the payee.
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
      'payer', JSONB_BUILD_OBJECT('user_id', auth.uid(), 'name', v_payer, 'role', v_role),
      'payee', JSONB_BUILD_OBJECT('supplier_id', v_supplier_id, 'name', v_supplier),
      'recorded_by', JSONB_BUILD_OBJECT('user_id', auth.uid(), 'name', v_payer, 'role', v_role),
      'supplier_name', v_supplier,
      'amount_snapshot', v_amount,
      'line_items', v_lines,
      'received_by', v_received_by,
      'issuing_bank', v_issuing_bank,
      'cheque_payee_name', v_payee,
      'cheque_date', v_cheque_date,
      'sending_bank', v_sending,
      'receiving_bank', v_receiving,
      'recipient_account_holder', v_holder,
      'recipient_account_last4', v_last4,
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
