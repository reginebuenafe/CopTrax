-- Proof of payment is now mandatory for every manual payment (Cash, Cheque and
-- Bank Transfer; contractual batches and Walk-in deliveries).
--
-- The validated, atomic implementation from migrations 100/101 is kept as an
-- internal function that clients can no longer call. record_manual_payment()
-- becomes a thin wrapper that enforces the proof requirement first, so every
-- other rule (role check, duplicate handling, audit trail, proof path and
-- storage checks) is unchanged.

ALTER FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT)
  RENAME TO _record_manual_payment_impl;

REVOKE ALL ON FUNCTION public._record_manual_payment_impl(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._record_manual_payment_impl(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public._record_manual_payment_impl(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM authenticated;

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
BEGIN
  IF auth.uid() IS NULL OR COALESCE(public.get_my_role(), '') <> 'Business Owner' THEN
    RAISE EXCEPTION 'Only the Business Owner can record a manual payment' USING ERRCODE = '42501';
  END IF;

  IF p_proof_path IS NULL OR BTRIM(p_proof_path) = '' THEN
    RAISE EXCEPTION 'Proof of payment is required' USING ERRCODE = '22023';
  END IF;

  RETURN public._record_manual_payment_impl(
    p_payment_id, p_delivery_id, p_method, p_details, p_proof_path, p_override_justification);
END;
$$;

REVOKE ALL ON FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.record_manual_payment(UUID, UUID, TEXT, JSONB, TEXT, TEXT) TO authenticated;
