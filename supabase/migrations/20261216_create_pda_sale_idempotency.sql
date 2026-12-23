-- Replace/create create_pda_sale RPC with idempotency via client_tx_id,
-- sequence-backed BL invoice numbering, camelCase + snake_case compatibility,
-- accurate net total/discount/balance calculation, and atomic stock deduction.

CREATE SEQUENCE IF NOT EXISTS public.pda_invoice_seq START 1000;

DROP FUNCTION IF EXISTS public.create_pda_sale(uuid, uuid, text, numeric, jsonb, numeric, text, date);

CREATE OR REPLACE FUNCTION public.create_pda_sale(
  p_seller_id uuid,
  p_client_id uuid,
  p_payment_method text,
  p_reg_amount numeric,
  p_items jsonb,
  p_discount numeric DEFAULT 0,
  p_check_number text DEFAULT NULL::text,
  p_due_date date DEFAULT NULL::date,
  p_client_tx_id text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_sale_id UUID;
  v_invoice_number TEXT;
  v_gross_total NUMERIC := 0;
  v_net_total NUMERIC := 0;
  v_item JSONB;
  v_prod_raw TEXT;
  v_prod_id UUID;
  v_qty NUMERIC;
  v_pu NUMERIC;
  v_line_disc NUMERIC;
  v_line_total NUMERIC;
  v_cost_price NUMERIC;
  v_norm_method TEXT;
  v_client_tx TEXT := NULLIF(BTRIM(COALESCE(p_client_tx_id, '')), '');
  v_existing RECORD;
  v_seller_code TEXT;
  v_client_code TEXT;
  v_client_name TEXT;
  v_created_at TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
BEGIN
  IF v_client_tx IS NOT NULL THEN
    SELECT id, invoice_number, total, reg_amount, payment_method
      INTO v_existing
    FROM public.sales
    WHERE client_tx_id = v_client_tx
    LIMIT 1;

    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'id', v_existing.id,
        'invoice_number', v_existing.invoice_number,
        'total', v_existing.total,
        'reg_amount', COALESCE(v_existing.reg_amount, 0),
        'payment_method', v_existing.payment_method,
        'status', 'already_processed',
        'client_tx_id', v_client_tx
      );
    END IF;
  END IF;

  v_norm_method := CASE LOWER(BTRIM(COALESCE(p_payment_method, '')))
    WHEN 'cash' THEN 'ESPECE'
    WHEN 'espece' THEN 'ESPECE'
    WHEN 'check' THEN 'CHEQ/EFF'
    WHEN 'cheque' THEN 'CHEQ/EFF'
    WHEN 'cheq/eff' THEN 'CHEQ/EFF'
    WHEN 'credit' THEN 'CREDIT'
    ELSE 'ESPECE'
  END;

  SELECT COALESCE(
    (SELECT pr.seller_code FROM public.profiles pr WHERE pr.id = p_seller_id LIMIT 1),
    (SELECT sl.seller_code FROM public.sellers sl WHERE sl.id = p_seller_id LIMIT 1),
    CASE WHEN p_seller_id::text ~ '^11111111-1111-1111-1111-111111111[0-9]{3}$'
      THEN RIGHT(p_seller_id::text, 3)
      ELSE NULL
    END
  ) INTO v_seller_code;

  SELECT c.code, c.name INTO v_client_code, v_client_name
  FROM public.clients c
  WHERE c.id = p_client_id
  LIMIT 1;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) LOOP
    v_qty := COALESCE((v_item->>'quantity')::numeric, 0);
    v_pu := COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'unit_price')::numeric, (v_item->>'pu')::numeric, 0);
    v_line_disc := COALESCE((v_item->>'discount')::numeric, 0);
    v_line_total := COALESCE((v_item->>'totalLine')::numeric, (v_item->>'total_line')::numeric, (v_item->>'total')::numeric, (v_qty * v_pu) - v_line_disc);
    v_gross_total := v_gross_total + v_line_total;
  END LOOP;

  v_net_total := GREATEST(0, v_gross_total - COALESCE(p_discount, 0));
  v_invoice_number := 'BL-' || nextval('public.pda_invoice_seq');

  INSERT INTO public.sales (
    client_id,
    seller_id,
    seller_code,
    client_code,
    client_name,
    total,
    total_amount,
    final_amount,
    gross_total,
    discount,
    discount_amount,
    reg_amount,
    payment_method,
    check_number,
    due_date,
    invoice_number,
    client_tx_id,
    external_id,
    status,
    created_at,
    sale_date
  )
  VALUES (
    p_client_id,
    p_seller_id,
    v_seller_code,
    COALESCE(v_client_code, p_client_id::text),
    COALESCE(v_client_name, 'Client POS'),
    v_net_total,
    v_gross_total,
    v_net_total,
    v_gross_total,
    COALESCE(p_discount, 0),
    COALESCE(p_discount, 0),
    COALESCE(p_reg_amount, 0),
    v_norm_method,
    NULLIF(p_check_number, ''),
    p_due_date,
    v_invoice_number,
    v_client_tx,
    COALESCE(v_client_tx, v_invoice_number),
    'validated',
    v_created_at,
    v_created_at
  )
  RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) LOOP
    v_prod_raw := COALESCE(NULLIF(v_item->>'productId', ''), NULLIF(v_item->>'product_id', ''), NULLIF(v_item->>'code', ''), 'ART');
    v_qty := COALESCE((v_item->>'quantity')::numeric, 0);
    v_pu := COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'unit_price')::numeric, (v_item->>'pu')::numeric, 0);
    v_line_disc := COALESCE((v_item->>'discount')::numeric, 0);
    v_line_total := COALESCE((v_item->>'totalLine')::numeric, (v_item->>'total_line')::numeric, (v_item->>'total')::numeric, (v_qty * v_pu) - v_line_disc);

    IF v_qty > 0 THEN
      IF v_prod_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_prod_id := v_prod_raw::uuid;
      ELSE
        v_prod_id := public.fn_ensure_pos_product(
          v_prod_raw,
          v_item->>'designation',
          v_pu,
          v_item->>'ref',
          COALESCE((v_item->>'packagingQty')::integer, (v_item->>'packaging_qty')::integer, 1)
        );
      END IF;

      v_cost_price := COALESCE(
        NULLIF((v_item->>'costPrice')::numeric, 0),
        NULLIF((v_item->>'cost_price')::numeric, 0),
        (SELECT COALESCE(p.cost, 0) FROM public.products p WHERE p.id = v_prod_id LIMIT 1),
        0
      );

      INSERT INTO public.sale_items (sale_id, product_id, quantity, unit_price, discount, total, cost_price)
      VALUES (v_sale_id, v_prod_id, v_qty, v_pu, v_line_disc, v_line_total, v_cost_price);

      UPDATE public.products
      SET stock = GREATEST(0, COALESCE(stock, 0) - v_qty)
      WHERE id = v_prod_id;

      UPDATE public.truck_inventory
      SET stock = GREATEST(0, COALESCE(stock, 0) - v_qty),
          updated_at = TIMEZONE('utc'::text, NOW())
      WHERE product_id = v_prod_id
        AND (seller_id = p_seller_id OR (v_seller_code IS NOT NULL AND seller_code = v_seller_code));

      INSERT INTO public.stock_movements (product_id, seller_code, change, reason, reference_id, client_tx_id, external_id, created_at)
      VALUES (
        v_prod_id,
        v_seller_code,
        -v_qty,
        'PDA_SALE ' || v_invoice_number,
        v_sale_id,
        v_client_tx,
        v_invoice_number || '-' || v_prod_id::text,
        v_created_at
      )
      ON CONFLICT (external_id) WHERE external_id IS NOT NULL AND external_id <> '' DO NOTHING;
    END IF;
  END LOOP;

  IF v_norm_method = 'CREDIT' OR v_net_total > COALESCE(p_reg_amount, 0) THEN
    UPDATE public.clients
    SET balance = COALESCE(balance, 0) + GREATEST(0, v_net_total - COALESCE(p_reg_amount, 0)),
        updated_at = TIMEZONE('utc'::text, NOW())
    WHERE id = p_client_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_sale_id,
    'invoice_number', v_invoice_number,
    'total', v_net_total,
    'reg_amount', COALESCE(p_reg_amount, 0),
    'payment_method', v_norm_method,
    'status', 'created',
    'client_tx_id', v_client_tx
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.create_pda_sale(uuid, uuid, text, numeric, jsonb, numeric, text, date, text) TO anon, authenticated;
