-- Critical security hardening.
--
--  1. Public signup can no longer create privileged accounts (role/status are
--     never read from client-controlled metadata).
--  2. Users can no longer change their own role, status or approval fields;
--     only an active Business Owner may change another user's account status.
--  3. create_payment_batch() requires an active Business Owner and rebuilds
--     every amount from trusted database records.
--  4. record_contractual_delivery() requires an active Weigher and derives
--     the staff identity from the session.
--  5. Internal SECURITY DEFINER functions are no longer callable by clients,
--     and get_my_role() no longer returns NULL (NULL made `<> 'Business Owner'`
--     guards silently pass).
--
-- Additive and backward compatible: no table data is changed or deleted, and
-- existing accounts, roles, payments and deliveries are untouched.

-- ── 0. Trusted role helpers ─────────────────────────────────────────────────
-- Never NULL: a caller without a profile gets '' so `<>` / `NOT IN` guards
-- fail closed. '=' / IN comparisons behave exactly as before.
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT r.role_name
    FROM public.users u
    JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = auth.uid()
  ), '')
$$;

-- True only for an Active account holding one of the roles.
CREATE OR REPLACE FUNCTION public.has_active_role(VARIADIC p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = auth.uid()
      AND u.account_status = 'Active'
      AND r.role_name = ANY (p_roles)
  )
$$;

CREATE OR REPLACE FUNCTION public.require_active_role(VARIADIC p_roles TEXT[])
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_active_role(VARIADIC p_roles) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.has_active_role(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_active_role(TEXT[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.require_active_role(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.require_active_role(TEXT[]) TO service_role;

-- ── 1. Signup: never trust client-supplied role / status ────────────────────
-- Every public signup is a Pending Supplier. Business Owner accounts are
-- seeded in the database; Weigher / Laboratory Staff are created by the
-- Business Owner through the create-staff-account Edge Function, which sets
-- the role and Active status with the service role after creation.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role_id INTEGER;
BEGIN
  SELECT role_id INTO v_role_id FROM public.roles WHERE role_name = 'Supplier';

  INSERT INTO public.users (user_id, role_id, email, account_status, created_at)
  VALUES (NEW.id, v_role_id, NEW.email, 'Pending', NOW())
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- ── 2. users: protect authorization fields ──────────────────────────────────
-- Clients can never insert profile rows (the signup trigger creates them).
DROP POLICY IF EXISTS "users_insert_own" ON public.users;

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users_update_bo" ON public.users;
CREATE POLICY "users_update_bo" ON public.users
  FOR UPDATE TO authenticated
  USING (public.has_active_role('Business Owner'))
  WITH CHECK (public.has_active_role('Business Owner'));

-- Column protection that cannot be bypassed through direct API requests.
-- Service-role Edge Functions and SECURITY DEFINER code run as a different
-- database role and are not affected.
CREATE OR REPLACE FUNCTION public.guard_user_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'User profiles are created by the system only' USING ERRCODE = '42501';
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.role_id IS DISTINCT FROM OLD.role_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'A user''s role cannot be changed directly' USING ERRCODE = '42501';
  END IF;

  IF (NEW.account_status, NEW.approved_by, NEW.approved_at)
     IS DISTINCT FROM (OLD.account_status, OLD.approved_by, OLD.approved_at) THEN
    IF NOT public.has_active_role('Business Owner') OR OLD.user_id = auth.uid() THEN
      RAISE EXCEPTION 'Only an active Business Owner can change another user''s account status'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.approved_by IS NOT NULL AND NEW.approved_by <> auth.uid() THEN
      RAISE EXCEPTION 'approved_by must be the approving Business Owner' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_user_privileged_fields ON public.users;
CREATE TRIGGER guard_user_privileged_fields
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_privileged_fields();

-- ── 3. create_payment_batch: authorization + trusted amounts ────────────────
-- Rebuilds every payment line from deliveries, weighing, laboratory, quality
-- and allocation records using the same rules the Payments page applies
-- (allocated weight is already the post-moisture-deduction final weight;
-- contract price or the spot price captured at delivery time). Client-sent
-- lines are only compared against the trusted result; any mismatch aborts.
CREATE OR REPLACE FUNCTION public._trusted_batch_lines(p_delivery_ids UUID[])
RETURNS TABLE (
  delivery_id           UUID,
  sequence_order        INTEGER,
  gross_weight_kg       NUMERIC,
  tare_weight_kg        NUMERIC,
  net_weight_kg         NUMERIC,
  moisture_content_pct  NUMERIC,
  moisture_deduction_kg NUMERIC,
  final_weight_kg       NUMERIC,
  price_type            public.price_type_enum,
  price_per_kg_used     NUMERIC,
  pca_discount_amount   NUMERIC,
  line_amount           NUMERIC,
  unrounded_amount      DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT d.delivery_id, da.sequence_order, wr.gross_weight_kg, wr.tare_weight_kg,
         w.net_kg, li.moisture_content_pct,
         w.net_kg - da.allocated_weight_kg,
         da.allocated_weight_kg,
         (CASE WHEN da.contract_id IS NULL THEN 'Spot' ELSE 'Negotiated' END)::public.price_type_enum,
         pr.per_kg,
         w.net_kg - da.allocated_weight_kg,
         (floor((da.allocated_weight_kg::DOUBLE PRECISION * pr.per_kg::DOUBLE PRECISION) * 100 + 0.5) / 100)::NUMERIC,
         da.allocated_weight_kg::DOUBLE PRECISION * pr.per_kg::DOUBLE PRECISION
  FROM public.deliveries d
  JOIN LATERAL (
    SELECT x.* FROM public.weighing_records x
    WHERE x.delivery_id = d.delivery_id
    ORDER BY x.weighed_at DESC, x.weighing_id DESC LIMIT 1
  ) wr ON TRUE
  JOIN LATERAL (
    SELECT q.* FROM public.quality_results q
    WHERE q.delivery_id = d.delivery_id
    ORDER BY q.evaluated_at DESC, q.quality_id DESC LIMIT 1
  ) qr ON qr.result = 'Accepted'
  JOIN public.laboratory_inspections li ON li.inspection_id = qr.inspection_id
  JOIN public.delivery_allocations da ON da.delivery_id = d.delivery_id
  LEFT JOIN public.contracts c ON c.contract_id = da.contract_id
  CROSS JOIN LATERAL (
    SELECT COALESCE((regexp_match(COALESCE(qr.remarks, ''), '(?:Discount|Deduction):\s*([\d.]+)%'))[1]::NUMERIC, 0) AS pct
  ) disc
  CROSS JOIN LATERAL (
    SELECT CASE WHEN disc.pct < 100
                THEN da.allocated_weight_kg / (1 - disc.pct / 100)
                ELSE da.allocated_weight_kg END AS net_kg
  ) w
  CROSS JOIN LATERAL (
    SELECT CASE WHEN da.contract_id IS NOT NULL
                THEN COALESCE(c.negotiated_price_per_kg, 0)
                ELSE COALESCE(da.spot_price_per_kg_at_delivery,
                              (SELECT s.price_per_kg FROM public.spot_price s LIMIT 1), 0)
           END AS per_kg
  ) pr
  WHERE d.delivery_id = ANY (p_delivery_ids)
$$;

REVOKE ALL ON FUNCTION public._trusted_batch_lines(UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._trusted_batch_lines(UUID[]) TO service_role;

CREATE OR REPLACE FUNCTION public.create_payment_batch(
  p_supplier_id         UUID,
  p_business_owner_id   UUID,
  p_payment_week        DATE,
  p_total_amount        NUMERIC,
  p_notification_msg    TEXT,
  p_details             JSONB
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid         UUID := auth.uid();
  v_ids         UUID[];
  v_locked      INTEGER;
  v_trusted_ids INTEGER;
  v_total       NUMERIC(14,2);
  v_payment_id  UUID;
  v_stamped     INTEGER;
  v_bad         INTEGER;
BEGIN
  PERFORM public.require_active_role('Business Owner');

  IF p_business_owner_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'A payment batch can only be created by the signed-in Business Owner' USING ERRCODE = '42501';
  END IF;
  IF p_supplier_id IS NULL OR p_payment_week IS NULL THEN
    RAISE EXCEPTION 'Supplier and payment week are required' USING ERRCODE = '22023';
  END IF;
  IF p_details IS NULL OR jsonb_typeof(p_details) <> 'array' OR jsonb_array_length(p_details) = 0 THEN
    RAISE EXCEPTION 'A payment batch needs at least one delivery line' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = p_supplier_id AND r.role_name = 'Supplier' AND u.account_status = 'Active'
  ) THEN
    RAISE EXCEPTION 'The supplier was not found or is not active' USING ERRCODE = '22023';
  END IF;

  SELECT ARRAY_AGG(DISTINCT (elem->>'delivery_id')::UUID)
    INTO v_ids FROM jsonb_array_elements(p_details) AS elem;
  IF v_ids IS NULL OR array_position(v_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Every line needs a delivery' USING ERRCODE = '22023';
  END IF;

  -- Lock in a fixed order so concurrent batches serialize instead of deadlocking.
  SELECT COUNT(*) INTO v_locked FROM (
    SELECT d.delivery_id FROM public.deliveries d
    WHERE d.delivery_id = ANY (v_ids)
      AND d.supplier_id = p_supplier_id
      AND d.delivery_source = 'Contract-based'
      AND d.delivery_status = 'Accepted'
      AND d.payment_id IS NULL
    ORDER BY d.delivery_id
    FOR UPDATE
  ) locked;
  IF v_locked <> cardinality(v_ids)
     OR EXISTS (SELECT 1 FROM public.payment_details pd WHERE pd.delivery_id = ANY (v_ids)) THEN
    RAISE EXCEPTION 'One or more deliveries are not eligible for this supplier or were already batched'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(DISTINCT t.delivery_id), (floor(SUM(t.unrounded_amount) * 100 + 0.5) / 100)::NUMERIC(14,2)
    INTO v_trusted_ids, v_total
    FROM public._trusted_batch_lines(v_ids) t;
  IF v_trusted_ids IS DISTINCT FROM cardinality(v_ids) THEN
    RAISE EXCEPTION 'One or more deliveries have no accepted quality result or allocation yet'
      USING ERRCODE = '22023';
  END IF;
  IF p_total_amount IS NULL OR ABS(p_total_amount - v_total) > 0.02 THEN
    RAISE EXCEPTION 'The batch total does not match the recorded deliveries' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.payments (
    supplier_id, business_owner_id, payment_week, total_amount, payment_status, payment_method
  ) VALUES (
    p_supplier_id, v_uid, p_payment_week, v_total, 'Pending', 'Bank Transfer'
  ) RETURNING payment_id INTO v_payment_id;

  INSERT INTO public.payment_details (
    payment_id, delivery_id, gross_weight_kg, tare_weight_kg, net_weight_kg,
    moisture_content_pct, moisture_deduction_kg, final_weight_kg, price_type,
    price_per_kg_used, pca_discount_amount, line_amount
  )
  SELECT v_payment_id, t.delivery_id, t.gross_weight_kg, t.tare_weight_kg, t.net_weight_kg,
         t.moisture_content_pct, t.moisture_deduction_kg, t.final_weight_kg, t.price_type,
         t.price_per_kg_used, t.pca_discount_amount, t.line_amount
  FROM public._trusted_batch_lines(v_ids) t
  ORDER BY t.delivery_id, t.sequence_order;

  -- The submitted lines must match what was just rebuilt from trusted data.
  WITH s AS (
    SELECT (e->>'delivery_id')::UUID AS delivery_id,
           e->>'price_type' AS price_type,
           ROUND((e->>'final_weight_kg')::NUMERIC, 3) AS fw,
           ROUND((e->>'price_per_kg_used')::NUMERIC, 2) AS pr,
           (e->>'line_amount')::NUMERIC AS amt,
           ROW_NUMBER() OVER (
             PARTITION BY (e->>'delivery_id'), e->>'price_type',
                          ROUND((e->>'final_weight_kg')::NUMERIC, 3),
                          ROUND((e->>'price_per_kg_used')::NUMERIC, 2)
             ORDER BY (e->>'line_amount')::NUMERIC) AS rn
    FROM jsonb_array_elements(p_details) e
  ), t AS (
    SELECT pd.delivery_id, pd.price_type::TEXT AS price_type,
           ROUND(pd.final_weight_kg, 3) AS fw, ROUND(pd.price_per_kg_used, 2) AS pr,
           pd.line_amount AS amt,
           ROW_NUMBER() OVER (
             PARTITION BY pd.delivery_id, pd.price_type,
                          ROUND(pd.final_weight_kg, 3), ROUND(pd.price_per_kg_used, 2)
             ORDER BY pd.line_amount) AS rn
    FROM public.payment_details pd WHERE pd.payment_id = v_payment_id
  )
  SELECT COUNT(*) INTO v_bad
  FROM s FULL JOIN t USING (delivery_id, price_type, fw, pr, rn)
  WHERE s.delivery_id IS NULL OR t.delivery_id IS NULL OR ABS(s.amt - t.amt) > 0.01;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'The submitted payment lines do not match the recorded deliveries' USING ERRCODE = '22023';
  END IF;

  UPDATE public.deliveries SET payment_id = v_payment_id
  WHERE delivery_id = ANY (v_ids) AND payment_id IS NULL;
  GET DIAGNOSTICS v_stamped = ROW_COUNT;
  IF v_stamped <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Deliveries were batched by another request' USING ERRCODE = '40001';
  END IF;

  -- The message is built here; the client-supplied text is ignored.
  INSERT INTO public.notifications (
    user_id, message, notification_type, related_entity_type, related_entity_id
  ) VALUES (
    p_supplier_id,
    'A payment of ₱' || TO_CHAR(v_total, 'FM999,999,999,990.00') || ' for ' || cardinality(v_ids) ||
      ' delivery(ies) is ready for release on ' || TO_CHAR(p_payment_week, 'Mon FMDD, YYYY') || '.',
    'Weekly Payment Ready', 'payments', v_payment_id
  );

  RETURN v_payment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_payment_batch(UUID, UUID, DATE, NUMERIC, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_payment_batch(UUID, UUID, DATE, NUMERIC, TEXT, JSONB) TO authenticated, service_role;

-- ── 4. record_contractual_delivery: authorization wrapper ───────────────────
-- The allocation engine (migrations 042 to 083) is unchanged and kept as an
-- internal function. The public function checks the caller first and passes
-- the authenticated user as the weigher.
ALTER FUNCTION public.record_contractual_delivery(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC)
  RENAME TO _record_contractual_delivery_impl;

REVOKE ALL ON FUNCTION public._record_contractual_delivery_impl(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._record_contractual_delivery_impl(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC)
  TO service_role;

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

  IF p_delivery_date IS NULL OR p_delivery_date > (now() AT TIME ZONE 'Asia/Manila')::DATE THEN
    RETURN JSONB_BUILD_OBJECT('error', 'The delivery date cannot be in the future.');
  END IF;

  IF p_gross_kg IS NULL OR p_tare_kg IS NULL THEN
    RETURN JSONB_BUILD_OBJECT('error', 'Gross and tare weights are required.');
  END IF;

  RETURN public._record_contractual_delivery_impl(
    p_supplier_id, v_uid, p_delivery_date, p_truck_plate, p_gross_kg, p_tare_kg);
END;
$$;

REVOKE ALL ON FUNCTION public.record_contractual_delivery(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_contractual_delivery(UUID, UUID, DATE, TEXT, NUMERIC, NUMERIC) TO authenticated, service_role;

-- ── 5. Function execution grants ────────────────────────────────────────────
-- (a) Internal functions are only used by triggers, other SECURITY DEFINER
--     functions, pg_cron or service-role Edge Functions. Clients must not call
--     them directly (several have no caller check at all).
-- (b) Client-callable RPCs keep EXECUTE for signed-in users only.
DO $$
DECLARE
  v_sig TEXT;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.accept_negotiation_and_create_contract(uuid,uuid)',
    'public.accept_counteroffer_and_create_contract(uuid,uuid)',
    'public.publish_contract_chat(uuid,uuid,boolean)',
    'public.request_owner_assistance(uuid)',
    'public.recompute_delivery_allocation(uuid)',
    'public.compute_supplier_rating(uuid)',
    'public.check_merge_eligibility()',
    'public.check_contract_deadlines()',
    'public.contract_allocation_detail(uuid)',
    'public.contract_allocation_reconciliation()',
    'public.payable_delivery_payment_lines(uuid)',
    'public.record_copra_sale(date,numeric)'
  ] LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY ARRAY[
    'public.record_audit_log(text,character varying,uuid)',
    'public.apply_delivery_correction(uuid,numeric)',
    'public.apply_delivery_correction_reverse_rejection(uuid,numeric)',
    'public.apply_weight_correction(uuid,date,text,numeric,numeric,integer,text)',
    'public.clear_issue_evidence(uuid)',
    'public.record_copra_sale(date,numeric,numeric)',
    'public.check_rate_limit(text,integer,integer)',
    'public.decline_current_proposal(uuid)',
    'public.auto_breach_overdue_contracts()',
    'public.auto_complete_fulfilled_contracts()'
  ] LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_sig);
    END IF;
  END LOOP;
END;
$$;
