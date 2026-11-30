-- Migration 083 re-created recompute_delivery_allocation() from the pre-074
-- body, silently restoring "v_mc <= 5.0" (0% deduction at exactly 5.0cc).
-- Migration 074 had fixed this: 5.0cc uses the literal PCA table row (2.0%).
-- This restores "v_mc < 5.0" and changes nothing else: the body below is
-- migration 083's function verbatim apart from that one comparison.
-- Existing deliveries computed at exactly MC = 5.0 since 083 are not
-- rewritten here.

CREATE OR REPLACE FUNCTION public.recompute_delivery_allocation(p_delivery_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result             public.quality_result_enum;
  v_mc                 DECIMAL(5,2);
  v_rounded_mc         DECIMAL(4,1);
  v_discount_pct       DECIMAL(5,2) := 0;
  v_net_kg             DECIMAL(12,3);
  v_final_kg           DECIMAL(12,3);
  v_remaining          DECIMAL(12,3);
  v_seq                INTEGER := 1;
  v_primary            UUID;
  v_orig_contract_ids  UUID[];
  v_contract_id        UUID;
  v_contracted_kg      DECIMAL(12,3);
  v_allocated_kg       DECIMAL(12,3);
  v_available_kg       DECIMAL(12,3);
  v_to_alloc           DECIMAL(12,3);
  v_spot_price         DECIMAL(12,4);
BEGIN
  SELECT qr.result, li.moisture_content_pct
  INTO   v_result, v_mc
  FROM   public.quality_results qr
  JOIN   public.laboratory_inspections li ON li.inspection_id = qr.inspection_id
  WHERE  qr.delivery_id = p_delivery_id
  ORDER  BY qr.evaluated_at DESC
  LIMIT  1;

  IF v_result IS DISTINCT FROM 'Accepted' THEN
    RETURN;
  END IF;

  SELECT wr.net_weight_kg INTO v_net_kg
  FROM public.weighing_records wr
  WHERE wr.delivery_id = p_delivery_id
  ORDER BY wr.weighed_at DESC
  LIMIT 1;

  IF v_mc IS NULL OR v_net_kg IS NULL OR v_net_kg <= 0 THEN
    RETURN;
  END IF;

  IF v_mc < 5.0 THEN
    v_discount_pct := 0;
  ELSE
    v_rounded_mc := ROUND(v_mc, 1);
    SELECT discount_value INTO v_discount_pct
    FROM public.pca_discount_table
    WHERE moisture_content_pct = v_rounded_mc;
    v_discount_pct := COALESCE(v_discount_pct, 0);
  END IF;

  v_final_kg := GREATEST(0, v_net_kg * (1 - v_discount_pct / 100.0));

  SELECT array_agg(contract_id ORDER BY sequence_order)
  INTO   v_orig_contract_ids
  FROM   public.delivery_allocations
  WHERE  delivery_id = p_delivery_id
    AND  contract_id IS NOT NULL;

  -- Preserve the delivery-time Spot price (set by record_contractual_
  -- delivery) rather than re-fetching today's spot price on recompute.
  SELECT spot_price_per_kg_at_delivery INTO v_spot_price
  FROM   public.delivery_allocations
  WHERE  delivery_id = p_delivery_id AND price_type = 'Spot'
  ORDER  BY sequence_order LIMIT 1;

  IF v_spot_price IS NULL THEN
    -- Legacy delivery predating this column — no historical price was
    -- ever captured for it, so there is nothing to preserve.
    SELECT price_per_kg INTO v_spot_price FROM public.spot_price LIMIT 1;
    v_spot_price := COALESCE(v_spot_price, 0);
  END IF;

  DELETE FROM public.delivery_allocations WHERE delivery_id = p_delivery_id;

  v_remaining := v_final_kg;
  v_primary   := NULL;

  IF v_orig_contract_ids IS NOT NULL THEN
    FOREACH v_contract_id IN ARRAY v_orig_contract_ids LOOP
      EXIT WHEN v_remaining <= 0.001;

      SELECT (contracted_tons * 1000)::DECIMAL(12,3) INTO v_contracted_kg
      FROM   public.contracts
      WHERE  contract_id = v_contract_id AND status = 'Active'
      FOR UPDATE;

      CONTINUE WHEN NOT FOUND;

      SELECT COALESCE(SUM(da.allocated_weight_kg), 0)
      INTO   v_allocated_kg
      FROM   public.delivery_allocations da
      JOIN   public.deliveries d ON d.delivery_id = da.delivery_id
      WHERE  da.contract_id = v_contract_id
        AND  d.delivery_status <> 'Rejected';

      v_available_kg := GREATEST(0, v_contracted_kg - v_allocated_kg);
      CONTINUE WHEN v_available_kg <= 0.001;

      v_to_alloc := LEAST(v_available_kg, v_remaining);
      IF v_primary IS NULL THEN
        v_primary := v_contract_id;
      END IF;

      INSERT INTO public.delivery_allocations
        (delivery_id, contract_id, allocated_weight_kg, price_type, sequence_order)
      VALUES
        (p_delivery_id, v_contract_id, v_to_alloc, 'Negotiated', v_seq);

      v_remaining := v_remaining - v_to_alloc;
      v_seq       := v_seq + 1;
    END LOOP;
  END IF;

  IF v_remaining > 0.001 THEN
    INSERT INTO public.delivery_allocations
      (delivery_id, contract_id, allocated_weight_kg, price_type, sequence_order,
       spot_price_per_kg_at_delivery)
    VALUES
      (p_delivery_id, NULL, v_remaining, 'Spot', v_seq, v_spot_price);
  END IF;

  UPDATE public.deliveries
  SET    contract_id = v_primary
  WHERE  delivery_id = p_delivery_id;
END;
$$;
