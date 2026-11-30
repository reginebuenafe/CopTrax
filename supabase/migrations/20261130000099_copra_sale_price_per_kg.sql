-- Persist the modal's selling price for the Copra Sales Report.
-- Existing sales retain NULL because their selling prices are unknown.
BEGIN;

ALTER TABLE public.copra_sales
  ADD COLUMN IF NOT EXISTS selling_price_per_kg NUMERIC(14,2)
    CHECK (selling_price_per_kg > 0 AND selling_price_per_kg < 'Infinity'::NUMERIC);

-- Keep the original two-argument RPC for existing callers. This overload
-- uses its owner, weight, and locked stock checks in the same transaction.
CREATE OR REPLACE FUNCTION public.record_copra_sale(
  p_date_sold DATE,
  p_net_weight_kg NUMERIC,
  p_selling_price_per_kg NUMERIC
)
RETURNS public.copra_sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_row public.copra_sales;
BEGIN
  IF public.get_my_role() IS DISTINCT FROM 'Business Owner' THEN
    RAISE EXCEPTION 'Only the Business Owner can record copra sales'
      USING ERRCODE = '42501';
  END IF;

  IF p_selling_price_per_kg IS NULL
     OR p_selling_price_per_kg::TEXT IN ('NaN', 'Infinity', '-Infinity')
     OR p_selling_price_per_kg <= 0
     OR round(p_selling_price_per_kg, 2) <> p_selling_price_per_kg THEN
    RAISE EXCEPTION 'Price per kg must be greater than zero with up to 2 decimal places'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO inserted_row
  FROM public.record_copra_sale(p_date_sold, p_net_weight_kg);

  UPDATE public.copra_sales
  SET selling_price_per_kg = p_selling_price_per_kg
  WHERE copra_sale_id = inserted_row.copra_sale_id
  RETURNING * INTO inserted_row;

  RETURN inserted_row;
END;
$$;

REVOKE ALL ON FUNCTION public.record_copra_sale(DATE, NUMERIC, NUMERIC)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_copra_sale(DATE, NUMERIC, NUMERIC)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
