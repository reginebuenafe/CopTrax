-- Extends preview_contractual_delivery() (migration 091) so it also returns
-- every Active contract that still has capacity, in allocation priority
-- (earliest due_date first), with its remaining kg. Still read-only: no
-- writes, no row locks. The authoritative allocation is made atomically by
-- record_contractual_delivery(), and the final allocation is recomputed from
-- the Final Weight after laboratory results.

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
  IF public.get_my_role() NOT IN ('Weigher', 'Business Owner') THEN
    RAISE EXCEPTION 'Not authorized';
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
GRANT EXECUTE ON FUNCTION public.preview_contractual_delivery(UUID, DECIMAL, DECIMAL) TO authenticated;
