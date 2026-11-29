-- Hardens the role checks of two functions added earlier this release.
--
-- get_my_role() returns NULL when the caller has no users/roles row, and
-- "IF NULL <> 'x'" / "IF NULL NOT IN (...)" does not raise in plpgsql, so the
-- previous guards silently let such a caller through. COALESCE makes a
-- missing role fail the check. preview_contractual_delivery() is also
-- revoked from anon, which holds its own default EXECUTE grant in Supabase.
-- Function bodies are otherwise unchanged from migrations 092 and 094.

CREATE OR REPLACE FUNCTION public.preview_contractual_delivery(
  p_supplier_id UUID,
  p_gross_kg    DECIMAL(12,3),
  p_tare_kg     DECIMAL(12,3)
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_net_kg         DECIMAL(12,3);
  v_spot_price     DECIMAL(12,4);
  v_remaining      DECIMAL(12,3);
  v_allocated_kg   DECIMAL(12,3);
  v_available_kg   DECIMAL(12,3);
  v_to_alloc       DECIMAL(12,3);
  v_contract       RECORD;
  v_rows           JSONB := '[]'::JSONB;
  v_contracts      JSONB := '[]'::JSONB;
  v_active_count   INTEGER := 0;
BEGIN
  IF COALESCE(public.get_my_role(), '') NOT IN ('Weigher', 'Business Owner') THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF p_gross_kg IS NULL OR p_tare_kg IS NULL OR p_gross_kg <= 0
     OR p_tare_kg < 0 OR p_tare_kg >= p_gross_kg THEN
    RETURN jsonb_build_object('error', 'Invalid weights.');
  END IF;

  v_net_kg := p_gross_kg - p_tare_kg;
  v_remaining := v_net_kg;

  SELECT price_per_kg INTO v_spot_price FROM public.spot_price LIMIT 1;
  v_spot_price := COALESCE(v_spot_price, 0);

  FOR v_contract IN
    SELECT c.contract_id, c.contract_number, c.negotiated_price_per_kg, c.due_date,
           (c.contracted_tons * 1000)::DECIMAL(12,3) AS contracted_kg
    FROM   public.contracts c
    WHERE  c.supplier_id = p_supplier_id
      AND  c.status = 'Active'
    ORDER  BY c.due_date ASC
  LOOP
    v_active_count := v_active_count + 1;

    SELECT COALESCE(SUM(da.allocated_weight_kg), 0)
    INTO   v_allocated_kg
    FROM   public.delivery_allocations da
    JOIN   public.deliveries d ON d.delivery_id = da.delivery_id
    WHERE  da.contract_id = v_contract.contract_id
      AND  d.delivery_status <> 'Rejected';

    v_available_kg := GREATEST(0, v_contract.contracted_kg - v_allocated_kg);
    CONTINUE WHEN v_available_kg <= 0.001;

    v_contracts := v_contracts || jsonb_build_object(
      'contract_number', v_contract.contract_number,
      'remaining_kg',    v_available_kg,
      'due_date',        v_contract.due_date,
      'price_per_kg',    v_contract.negotiated_price_per_kg
    );

    CONTINUE WHEN v_remaining <= 0.001;

    v_to_alloc := LEAST(v_available_kg, v_remaining);
    v_rows := v_rows || jsonb_build_object(
      'contract_number',     v_contract.contract_number,
      'allocated_weight_kg', v_to_alloc,
      'price_type',          'Negotiated',
      'price_per_kg',        v_contract.negotiated_price_per_kg
    );
    v_remaining := v_remaining - v_to_alloc;
  END LOOP;

  IF v_remaining > 0.001 THEN
    v_rows := v_rows || jsonb_build_object(
      'contract_number',     NULL,
      'allocated_weight_kg', v_remaining,
      'price_type',          'Spot',
      'price_per_kg',        v_spot_price
    );
  END IF;

  RETURN jsonb_build_object(
    'net_kg',                v_net_kg,
    'active_contract_count', v_active_count,
    'contracts',             v_contracts,
    'allocations',           v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_contractual_delivery(UUID, DECIMAL, DECIMAL) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.preview_contractual_delivery(UUID, DECIMAL, DECIMAL) FROM anon;
GRANT EXECUTE ON FUNCTION public.preview_contractual_delivery(UUID, DECIMAL, DECIMAL) TO authenticated;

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
  IF COALESCE(public.get_my_role(), '') <> 'Business Owner' THEN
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
