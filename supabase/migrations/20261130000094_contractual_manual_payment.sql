-- Manual ("Mark as Paid") recording of contractual payment batches.
--
-- Lets the Business Owner record a payment that was made outside Xendit
-- (cash, cheque, manual bank transfer). It reuses the same finalization
-- artifacts as a successful Xendit payout — Released status, payment_date,
-- reference_number, sequence-backed e-receipt, Supplier notification — but
-- never calls Xendit. The existing Xendit release flow is untouched.

ALTER TYPE public.payment_method_enum ADD VALUE IF NOT EXISTS 'Cheque';

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS paid_manually BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS paid_by UUID REFERENCES public.users(user_id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.mark_payment_paid_manually(
  p_payment_id UUID,
  p_method     TEXT,
  p_reference  TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment        public.payments;
  v_reference      TEXT := NULLIF(BTRIM(COALESCE(p_reference, '')), '');
  v_receipt_number TEXT;
BEGIN
  IF public.get_my_role() <> 'Business Owner' THEN
    RAISE EXCEPTION 'Only the Business Owner can mark a payment as paid' USING ERRCODE = '42501';
  END IF;

  IF p_method NOT IN ('Cash', 'Cheque', 'Bank Transfer') THEN
    RAISE EXCEPTION 'Unsupported payment method' USING ERRCODE = '22023';
  END IF;

  IF p_method = 'Cheque' THEN
    IF v_reference IS NULL OR v_reference !~ '^[A-Za-z0-9-]{4,30}$' THEN
      RAISE EXCEPTION 'A valid cheque number is required (4–30 letters, digits or hyphens)' USING ERRCODE = '22023';
    END IF;
  ELSIF p_method = 'Bank Transfer' THEN
    IF v_reference IS NULL THEN
      RAISE EXCEPTION 'A transaction reference is required for a bank transfer' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_reference IS NOT NULL AND LENGTH(v_reference) > 100 THEN
    RAISE EXCEPTION 'Reference is too long' USING ERRCODE = '22023';
  END IF;

  -- Row lock: a concurrent manual mark, Xendit release, or webhook cannot
  -- interleave with this check-and-update.
  SELECT * INTO v_payment FROM public.payments WHERE payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.payment_status = 'Released' THEN
    RAISE EXCEPTION 'This payment has already been paid' USING ERRCODE = '22023';
  END IF;
  IF v_payment.payment_status = 'Processing' THEN
    RAISE EXCEPTION 'A Xendit disbursement is in progress for this payment' USING ERRCODE = '22023';
  END IF;

  v_receipt_number := public.create_payment_receipt(p_payment_id);

  UPDATE public.payments
  SET payment_status   = 'Released',
      payment_method   = p_method::public.payment_method_enum,
      reference_number = v_reference,
      payment_date     = CURRENT_DATE,
      paid_manually    = TRUE,
      paid_by          = auth.uid()
  WHERE payment_id = p_payment_id;

  INSERT INTO public.notifications
    (user_id, notification_type, message, related_entity_type, related_entity_id)
  VALUES (
    v_payment.supplier_id,
    'Payment Released',
    'Payment of ₱' || TO_CHAR(v_payment.total_amount, 'FM999,999,999,990.00') ||
      ' has been paid via ' || p_method ||
      COALESCE('. Reference: ' || v_reference, '.'),
    'payments',
    p_payment_id
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id)
  VALUES (auth.uid(), 'Marked payment as paid (' || p_method || ')', 'payments', p_payment_id);

  RETURN jsonb_build_object(
    'receipt_number',   v_receipt_number,
    'reference_number', v_reference,
    'payment_method',   p_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_payment_paid_manually(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_payment_paid_manually(UUID, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_payment_paid_manually(UUID, TEXT, TEXT) TO authenticated;
