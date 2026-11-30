-- Business Owner override: correct the MC of a currently-Rejected contractual
-- delivery. apply_delivery_correction() (migration 076) keeps refusing a
-- Rejected delivery; this is a separate Business-Owner-only function so the
-- existing Accepted-delivery flow is unchanged and Weighing/Lab Staff have
-- no path to it.
--
-- Replays what the Lab's Accept path produces, in ONE transaction:
--   1. save the corrected MC, set the quality result to Accepted
--   2. recompute_delivery_allocation(): existing Final-Weight cascade engine
--      (PCA lookup, originally-assigned contracts re-filled, overflow to Spot).
--      It deletes and re-inserts this delivery's own allocation rows, so
--      allocations are never duplicated.
--   3. flip the delivery to Accepted (existing trigger auto-completes any
--      contract this fills)
--   4. create the Resecada inventory batch only if none exists
--   5. notify the Supplier, write the delivery_corrections audit row, resolve
--      the issue.
-- A Rejected delivery is never payable, so it has no payment row. If one is
-- somehow found, the function refuses instead of touching financial records.

CREATE OR REPLACE FUNCTION public.apply_delivery_correction_reverse_rejection(
  p_issue_report_id UUID,
  p_corrected_value NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_issue          public.delivery_issue_reports;
  v_delivery       public.deliveries;
  v_quality_id     UUID;
  v_inspection_id  UUID;
  v_quality_result public.quality_result_enum;
  v_old_mc         NUMERIC;
  v_rounded_mc     DECIMAL(4,1);
  v_discount_pct   NUMERIC := 0;
  v_final_kg       NUMERIC;
  v_contract_refs  TEXT;
BEGIN
  IF COALESCE(public.get_my_role(), '') <> 'Business Owner' THEN
    RAISE EXCEPTION 'Only the Business Owner can apply a correction' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_issue FROM public.delivery_issue_reports
  WHERE issue_report_id = p_issue_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Issue report not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_issue.status = 'Resolved' THEN
    RAISE EXCEPTION 'This issue has already been resolved' USING ERRCODE = '22023';
  END IF;
  IF v_issue.issue_type <> 'MC Correction' THEN
    RAISE EXCEPTION 'Only an MC Correction can override a rejection' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_delivery FROM public.deliveries
  WHERE delivery_id = v_issue.delivery_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked delivery not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_delivery.delivery_source <> 'Contract-based' THEN
    RAISE EXCEPTION 'MC Correction only applies to contractual deliveries' USING ERRCODE = '22023';
  END IF;
  IF v_delivery.delivery_status <> 'Rejected' THEN
    RAISE EXCEPTION 'This delivery is not Rejected' USING ERRCODE = '22023';
  END IF;

  IF p_corrected_value IS NULL OR p_corrected_value <= 0 THEN
    RAISE EXCEPTION 'Corrected value must be greater than zero' USING ERRCODE = '22023';
  END IF;
  IF p_corrected_value > 20.2 THEN
    RAISE EXCEPTION 'A corrected MC above 20.2cc keeps this delivery Rejected, so there is nothing to override.' USING ERRCODE = '22023';
  END IF;

  IF v_delivery.payment_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.payment_details WHERE delivery_id = v_delivery.delivery_id) THEN
    RAISE EXCEPTION 'This rejected delivery is already linked to a payment record; it cannot be changed here.' USING ERRCODE = '22023';
  END IF;

  SELECT qr.quality_id, qr.inspection_id, li.moisture_content_pct, qr.result
  INTO v_quality_id, v_inspection_id, v_old_mc, v_quality_result
  FROM public.quality_results qr
  JOIN public.laboratory_inspections li ON li.inspection_id = qr.inspection_id
  WHERE qr.delivery_id = v_delivery.delivery_id
  ORDER BY qr.evaluated_at DESC
  LIMIT 1
  FOR UPDATE OF qr;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No quality result found for this delivery' USING ERRCODE = 'P0002';
  END IF;
  IF v_quality_result <> 'Rejected' THEN
    RAISE EXCEPTION 'This delivery is not Rejected' USING ERRCODE = '22023';
  END IF;

  -- Same literal PCA lookup convention as everywhere else: MC < 5.0 -> 0%,
  -- otherwise round to the nearest 0.1 and read pca_discount_table.
  IF p_corrected_value < 5.0 THEN
    v_discount_pct := 0;
  ELSE
    v_rounded_mc := ROUND(p_corrected_value, 1);
    SELECT discount_value INTO v_discount_pct
    FROM public.pca_discount_table WHERE moisture_content_pct = v_rounded_mc;
    v_discount_pct := COALESCE(v_discount_pct, 0);
  END IF;

  UPDATE public.laboratory_inspections
  SET moisture_content_pct = p_corrected_value
  WHERE inspection_id = v_inspection_id;

  UPDATE public.quality_results
  SET result  = 'Accepted',
      remarks = 'Moisture content ' || p_corrected_value || 'cc. Deduction: ' || v_discount_pct
                || '%. (Corrected by Business Owner; previously Rejected.)'
  WHERE quality_id = v_quality_id;

  -- Allocations are rebuilt from the Final Weight while the delivery is
  -- still Rejected (the over-allocation guard ignores Rejected deliveries),
  -- then the status flip fires contract auto-completion on final values.
  PERFORM public.recompute_delivery_allocation(v_delivery.delivery_id);

  SELECT COALESCE(SUM(allocated_weight_kg), 0) INTO v_final_kg
  FROM public.delivery_allocations WHERE delivery_id = v_delivery.delivery_id;

  UPDATE public.deliveries
  SET delivery_status = 'Accepted'
  WHERE delivery_id = v_delivery.delivery_id;

  IF EXISTS (SELECT 1 FROM public.inventory_batches WHERE delivery_id = v_delivery.delivery_id) THEN
    UPDATE public.inventory_batches
    SET weight_kg = v_final_kg
    WHERE delivery_id = v_delivery.delivery_id;
  ELSE
    INSERT INTO public.inventory_batches
      (delivery_id, source_type, batch_status, weight_kg, recorded_date)
    VALUES
      (v_delivery.delivery_id, 'Contractual', 'Resecada', v_final_kg, v_delivery.delivery_date);
  END IF;

  IF v_delivery.supplier_id IS NOT NULL THEN
    SELECT string_agg(DISTINCT c.contract_number, ', ') INTO v_contract_refs
    FROM public.delivery_allocations da
    JOIN public.contracts c ON c.contract_id = da.contract_id
    WHERE da.delivery_id = v_delivery.delivery_id;

    INSERT INTO public.notifications
      (user_id, notification_type, message, related_entity_type, related_entity_id)
    VALUES (
      v_delivery.supplier_id,
      'Delivery Accepted',
      'Your delivery' || COALESCE(' under ' || v_contract_refs, '') ||
      ' was re-assessed after a moisture correction and is now accepted. Moisture: ' ||
      p_corrected_value || 'cc.',
      'deliveries',
      v_delivery.delivery_id
    );
  END IF;

  INSERT INTO public.delivery_corrections (
    issue_report_id, delivery_id, issue_type, old_value, corrected_value,
    submitted_by, resolved_by, date_reported
  ) VALUES (
    p_issue_report_id, v_delivery.delivery_id, v_issue.issue_type, v_old_mc, p_corrected_value,
    v_issue.reported_by, auth.uid(), v_issue.created_at
  );

  UPDATE public.delivery_issue_reports
  SET status = 'Resolved', reviewed_by = auth.uid(), reviewed_at = NOW()
  WHERE issue_report_id = p_issue_report_id;

  RETURN jsonb_build_object(
    'old_value', v_old_mc,
    'corrected_value', p_corrected_value,
    'payment_note', NULL,
    'reversed_rejection', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_delivery_correction_reverse_rejection(UUID, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_delivery_correction_reverse_rejection(UUID, NUMERIC) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_delivery_correction_reverse_rejection(UUID, NUMERIC) TO authenticated;
