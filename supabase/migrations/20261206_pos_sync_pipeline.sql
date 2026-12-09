-- ==============================================================================
-- Migration: 20261206_pos_sync_pipeline.sql
-- Purpose: Guarantee end-to-end persistence from SALGES_pos mobile screens
--          into Supabase PostgreSQL (clients, visits, sectors, affectations,
--          sales, payments, expenses, stock movements, closures, and field ops)
--          and full read/write compatibility with SALGES_Desktop.
-- ==============================================================================

-- 1. Extend public.clients with full POS/Desktop operational parity columns
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS ext_id TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS vendeur_code TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS agency_code TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS commerciale TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS shop_status TEXT DEFAULT 'ACTIF';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS closed_reason TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS casiers_balance INTEGER DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS plafond NUMERIC DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS client_comptant BOOLEAN DEFAULT TRUE;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS client_plafonner BOOLEAN DEFAULT FALSE;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS echeance_jours INTEGER DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS desact_restrictions_gps BOOLEAN DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_ext_id_unique
  ON public.clients (ext_id) WHERE ext_id IS NOT NULL AND ext_id <> '';
CREATE INDEX IF NOT EXISTS idx_clients_vendeur_code
  ON public.clients (vendeur_code) WHERE vendeur_code IS NOT NULL;

-- 2. Extend sectors, sales, expenses, payments, financial_movements, truck_inventory, stock_movements
ALTER TABLE public.sectors ADD COLUMN IF NOT EXISTS agency_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sectors_code_unique
  ON public.sectors (code) WHERE code IS NOT NULL AND code <> '';

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS seller_code TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_code TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_name TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS gross_total NUMERIC DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS exchange_total NUMERIC DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS exchange_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS casiers_delivered INTEGER DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS casiers_returned INTEGER DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS cancel_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_external_id_unique
  ON public.sales (external_id) WHERE external_id IS NOT NULL AND external_id <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_invoice_number_unique
  ON public.sales (invoice_number) WHERE invoice_number IS NOT NULL AND invoice_number <> '';
CREATE INDEX IF NOT EXISTS idx_sales_seller_code
  ON public.sales (seller_code) WHERE seller_code IS NOT NULL;

ALTER TABLE public.expenses ALTER COLUMN seller_id DROP NOT NULL;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS seller_code TEXT;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_external_id_unique
  ON public.expenses (external_id) WHERE external_id IS NOT NULL AND external_id <> '';

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS seller_code TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS client_code TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS check_number TEXT;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_external_id_unique
  ON public.payments (external_id) WHERE external_id IS NOT NULL AND external_id <> '';

ALTER TABLE public.financial_movements ADD COLUMN IF NOT EXISTS seller_code TEXT;
ALTER TABLE public.financial_movements ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_financial_movements_external_id_unique
  ON public.financial_movements (external_id) WHERE external_id IS NOT NULL AND external_id <> '';

ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS seller_code TEXT;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_movements_external_id_unique
  ON public.stock_movements (external_id) WHERE external_id IS NOT NULL AND external_id <> '';

ALTER TABLE public.truck_inventory ADD COLUMN IF NOT EXISTS seller_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_truck_inventory_seller_product_unique
  ON public.truck_inventory (seller_code, product_id)
  WHERE seller_code IS NOT NULL AND product_id IS NOT NULL;

-- 3. Keep create_pda_sale SECURITY INVOKER so it works safely with scoped RLS
DO $$
BEGIN
  IF to_regprocedure('public.create_pda_sale(uuid,uuid,text,numeric,jsonb,numeric,text,date)') IS NOT NULL THEN
    ALTER FUNCTION public.create_pda_sale(uuid,uuid,text,numeric,jsonb,numeric,text,date) SECURITY INVOKER;
  END IF;
END;
$$;

-- 4. Helper: resolve or create canonical client UUID from ext_id / id / code
CREATE OR REPLACE FUNCTION public.fn_ensure_pos_client(
  p_ext_id TEXT DEFAULT NULL,
  p_code TEXT DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_sector TEXT DEFAULT NULL,
  p_ice TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_prix_type TEXT DEFAULT NULL,
  p_qr_code TEXT DEFAULT NULL,
  p_type TEXT DEFAULT NULL,
  p_balance NUMERIC DEFAULT NULL,
  p_casiers_balance INTEGER DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT NULL,
  p_shop_status TEXT DEFAULT NULL,
  p_closed_reason TEXT DEFAULT NULL,
  p_closed_at TIMESTAMPTZ DEFAULT NULL,
  p_latitude DOUBLE PRECISION DEFAULT NULL,
  p_longitude DOUBLE PRECISION DEFAULT NULL,
  p_visit_frequency TEXT DEFAULT NULL,
  p_visit_days JSONB DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_last_visit_at TIMESTAMPTZ DEFAULT NULL,
  p_last_visit_outcome TEXT DEFAULT NULL,
  p_vendeur_code TEXT DEFAULT NULL,
  p_agency_code TEXT DEFAULT NULL,
  p_commerciale TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
  v_clean_ext TEXT := NULLIF(BTRIM(COALESCE(p_ext_id, '')), '');
  v_clean_code TEXT := NULLIF(BTRIM(COALESCE(p_code, '')), '');
  v_sector_id UUID;
BEGIN
  -- 1. Try UUID match if p_ext_id looks like UUID
  IF v_clean_ext ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id INTO v_id FROM public.clients WHERE id = v_clean_ext::uuid LIMIT 1;
  END IF;

  -- 2. Match by ext_id
  IF v_id IS NULL AND v_clean_ext IS NOT NULL THEN
    SELECT id INTO v_id FROM public.clients WHERE ext_id = v_clean_ext LIMIT 1;
  END IF;

  -- 3. Match by code
  IF v_id IS NULL AND v_clean_code IS NOT NULL THEN
    SELECT id INTO v_id FROM public.clients WHERE code = v_clean_code LIMIT 1;
  END IF;

  -- 4. Resolve optional sector UUID by name
  IF NULLIF(BTRIM(COALESCE(p_sector, '')), '') IS NOT NULL THEN
    SELECT id INTO v_sector_id FROM public.sectors WHERE LOWER(BTRIM(name)) = LOWER(BTRIM(p_sector)) LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.clients (
      ext_id, code, name, phone, address, sector, sector_id, ice, email,
      balance, casiers_balance, prix_type, qr_code, type,
      is_active, shop_status, closed_reason, closed_at,
      latitude, longitude, visit_frequency, visit_days, notes,
      last_visit_at, last_visit_outcome, vendeur_code, agency_code, commerciale, updated_at
    )
    VALUES (
      CASE WHEN v_clean_ext IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c2 WHERE c2.ext_id = v_clean_ext) THEN v_clean_ext ELSE NULL END,
      COALESCE(v_clean_code, v_clean_ext, 'POS-' || SUBSTR(MD5(COALESCE(p_name, '') || CLOCK_TIMESTAMP()::TEXT), 1, 8)),
      COALESCE(NULLIF(BTRIM(COALESCE(p_name, '')), ''), 'Client ' || COALESCE(v_clean_code, v_clean_ext, 'POS')),
      NULLIF(BTRIM(COALESCE(p_phone, '')), ''),
      NULLIF(BTRIM(COALESCE(p_address, '')), ''),
      NULLIF(BTRIM(COALESCE(p_sector, '')), ''),
      v_sector_id,
      NULLIF(BTRIM(COALESCE(p_ice, '')), ''),
      NULLIF(BTRIM(COALESCE(p_email, '')), ''),
      COALESCE(p_balance, 0),
      COALESCE(p_casiers_balance, 0),
      COALESCE(NULLIF(BTRIM(COALESCE(p_prix_type, '')), ''), 'detail'),
      NULLIF(BTRIM(COALESCE(p_qr_code, '')), ''),
      NULLIF(BTRIM(COALESCE(p_type, '')), ''),
      COALESCE(p_is_active, TRUE),
      COALESCE(NULLIF(BTRIM(COALESCE(p_shop_status, '')), ''), CASE WHEN p_is_active IS FALSE THEN 'FERME' ELSE 'ACTIF' END),
      p_closed_reason,
      p_closed_at,
      p_latitude,
      p_longitude,
      NULLIF(BTRIM(COALESCE(p_visit_frequency, '')), ''),
      p_visit_days,
      p_notes,
      p_last_visit_at,
      p_last_visit_outcome,
      NULLIF(BTRIM(COALESCE(p_vendeur_code, '')), ''),
      NULLIF(BTRIM(COALESCE(p_agency_code, '')), ''),
      NULLIF(BTRIM(COALESCE(p_commerciale, '')), ''),
      TIMEZONE('utc'::TEXT, NOW())
    )
    ON CONFLICT (code) DO UPDATE
      SET
        ext_id = COALESCE(EXCLUDED.ext_id, public.clients.ext_id),
        name = COALESCE(NULLIF(BTRIM(COALESCE(p_name, '')), ''), public.clients.name),
        phone = COALESCE(NULLIF(BTRIM(COALESCE(p_phone, '')), ''), public.clients.phone),
        address = COALESCE(NULLIF(BTRIM(COALESCE(p_address, '')), ''), public.clients.address),
        sector = COALESCE(NULLIF(BTRIM(COALESCE(p_sector, '')), ''), public.clients.sector),
        sector_id = COALESCE(v_sector_id, public.clients.sector_id),
        ice = COALESCE(NULLIF(BTRIM(COALESCE(p_ice, '')), ''), public.clients.ice),
        email = COALESCE(NULLIF(BTRIM(COALESCE(p_email, '')), ''), public.clients.email),
        balance = COALESCE(p_balance, public.clients.balance),
        casiers_balance = COALESCE(p_casiers_balance, public.clients.casiers_balance),
        prix_type = COALESCE(NULLIF(BTRIM(COALESCE(p_prix_type, '')), ''), public.clients.prix_type),
        qr_code = COALESCE(NULLIF(BTRIM(COALESCE(p_qr_code, '')), ''), public.clients.qr_code),
        type = COALESCE(NULLIF(BTRIM(COALESCE(p_type, '')), ''), public.clients.type),
        is_active = COALESCE(p_is_active, public.clients.is_active),
        shop_status = COALESCE(p_shop_status, public.clients.shop_status),
        closed_reason = COALESCE(p_closed_reason, public.clients.closed_reason),
        closed_at = COALESCE(p_closed_at, public.clients.closed_at),
        latitude = COALESCE(p_latitude, public.clients.latitude),
        longitude = COALESCE(p_longitude, public.clients.longitude),
        visit_frequency = COALESCE(p_visit_frequency, public.clients.visit_frequency),
        visit_days = COALESCE(p_visit_days, public.clients.visit_days),
        notes = COALESCE(p_notes, public.clients.notes),
        last_visit_at = COALESCE(p_last_visit_at, public.clients.last_visit_at),
        last_visit_outcome = COALESCE(p_last_visit_outcome, public.clients.last_visit_outcome),
        vendeur_code = COALESCE(NULLIF(BTRIM(COALESCE(p_vendeur_code, '')), ''), public.clients.vendeur_code),
        agency_code = COALESCE(NULLIF(BTRIM(COALESCE(p_agency_code, '')), ''), public.clients.agency_code),
        commerciale = COALESCE(NULLIF(BTRIM(COALESCE(p_commerciale, '')), ''), public.clients.commerciale),
        updated_at = TIMEZONE('utc'::TEXT, NOW())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.clients
    SET
      ext_id = CASE WHEN v_clean_ext IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c2 WHERE c2.ext_id = v_clean_ext AND c2.id <> v_id) THEN v_clean_ext ELSE ext_id END,
      code = CASE WHEN v_clean_code IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clients c2 WHERE c2.code = v_clean_code AND c2.id <> v_id) THEN v_clean_code ELSE code END,
      name = COALESCE(NULLIF(BTRIM(COALESCE(p_name, '')), ''), name),
      phone = COALESCE(NULLIF(BTRIM(COALESCE(p_phone, '')), ''), phone),
      address = COALESCE(NULLIF(BTRIM(COALESCE(p_address, '')), ''), address),
      sector = COALESCE(NULLIF(BTRIM(COALESCE(p_sector, '')), ''), sector),
      sector_id = COALESCE(v_sector_id, sector_id),
      ice = COALESCE(NULLIF(BTRIM(COALESCE(p_ice, '')), ''), ice),
      email = COALESCE(NULLIF(BTRIM(COALESCE(p_email, '')), ''), email),
      balance = COALESCE(p_balance, balance),
      casiers_balance = COALESCE(p_casiers_balance, casiers_balance),
      prix_type = COALESCE(NULLIF(BTRIM(COALESCE(p_prix_type, '')), ''), prix_type),
      qr_code = COALESCE(NULLIF(BTRIM(COALESCE(p_qr_code, '')), ''), qr_code),
      type = COALESCE(NULLIF(BTRIM(COALESCE(p_type, '')), ''), type),
      is_active = COALESCE(p_is_active, is_active),
      shop_status = COALESCE(p_shop_status, shop_status),
      closed_reason = CASE WHEN p_shop_status = 'ACTIF' THEN NULL ELSE COALESCE(p_closed_reason, closed_reason) END,
      closed_at = CASE WHEN p_shop_status = 'ACTIF' THEN NULL ELSE COALESCE(p_closed_at, closed_at) END,
      latitude = COALESCE(p_latitude, latitude),
      longitude = COALESCE(p_longitude, longitude),
      visit_frequency = COALESCE(p_visit_frequency, visit_frequency),
      visit_days = COALESCE(p_visit_days, visit_days),
      notes = COALESCE(p_notes, notes),
      last_visit_at = COALESCE(p_last_visit_at, last_visit_at),
      last_visit_outcome = COALESCE(p_last_visit_outcome, last_visit_outcome),
      vendeur_code = COALESCE(NULLIF(BTRIM(COALESCE(p_vendeur_code, '')), ''), vendeur_code),
      agency_code = COALESCE(NULLIF(BTRIM(COALESCE(p_agency_code, '')), ''), agency_code),
      commerciale = COALESCE(NULLIF(BTRIM(COALESCE(p_commerciale, '')), ''), commerciale),
      updated_at = TIMEZONE('utc'::TEXT, NOW())
    WHERE id = v_id;
  END IF;

  RETURN v_id;
END;
$$;

-- 5. Helper: resolve or create canonical product UUID from code/ext_id
CREATE OR REPLACE FUNCTION public.fn_ensure_pos_product(
  p_code TEXT,
  p_designation TEXT DEFAULT NULL,
  p_pu NUMERIC DEFAULT 0,
  p_ref TEXT DEFAULT NULL,
  p_packaging_qty INTEGER DEFAULT 1
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
  v_clean_code TEXT := REGEXP_REPLACE(BTRIM(COALESCE(p_code, '')), '^prod-', '', 'i');
  v_name TEXT := COALESCE(NULLIF(BTRIM(COALESCE(p_designation, '')), ''), 'Article ' || v_clean_code);
  v_pu NUMERIC := GREATEST(0, COALESCE(p_pu, 0));
  v_pack INTEGER := GREATEST(1, COALESCE(p_packaging_qty, 1));
BEGIN
  IF p_code ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id INTO v_id FROM public.products WHERE id = p_code::uuid LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;

  IF v_clean_code = '' THEN v_clean_code := 'ART-' || SUBSTR(MD5(v_name), 1, 6); END IF;

  SELECT id INTO v_id FROM public.products WHERE code = v_clean_code LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.products (
    code, name, designation, unit_price, pu, price, cost,
    stock, stock_quantity, min_stock, packaging_qty, ref, is_active, is_mobile
  )
  VALUES (
    v_clean_code, v_name, v_name, v_pu, v_pu, v_pu, 0,
    0, 0, 0, v_pack, NULLIF(BTRIM(COALESCE(p_ref, '')), ''), TRUE, TRUE
  )
  ON CONFLICT (code) DO UPDATE
    SET updated_at = TIMEZONE('utc'::TEXT, NOW())
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- 6. RPC: pos_sync_client (JSONB payload -> upsert public.clients)
CREATE OR REPLACE FUNCTION public.pos_sync_client(p_payload JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
BEGIN
  v_id := public.fn_ensure_pos_client(
    p_ext_id => p_payload->>'ext_id',
    p_code => p_payload->>'code',
    p_name => p_payload->>'name',
    p_phone => p_payload->>'phone',
    p_address => p_payload->>'address',
    p_sector => p_payload->>'sector',
    p_ice => p_payload->>'ice',
    p_email => p_payload->>'email',
    p_prix_type => p_payload->>'prix_type',
    p_qr_code => p_payload->>'qr_code',
    p_type => p_payload->>'type',
    p_balance => CASE WHEN p_payload ? 'balance' AND p_payload->>'balance' IS NOT NULL THEN (p_payload->>'balance')::numeric ELSE NULL END,
    p_casiers_balance => CASE WHEN p_payload ? 'casiers_balance' AND p_payload->>'casiers_balance' IS NOT NULL THEN (p_payload->>'casiers_balance')::integer ELSE NULL END,
    p_is_active => CASE WHEN p_payload ? 'is_active' AND p_payload->>'is_active' IS NOT NULL THEN (p_payload->>'is_active')::boolean ELSE NULL END,
    p_shop_status => p_payload->>'shop_status',
    p_closed_reason => p_payload->>'closed_reason',
    p_closed_at => CASE WHEN p_payload ? 'closed_at' AND NULLIF(p_payload->>'closed_at', '') IS NOT NULL THEN (p_payload->>'closed_at')::timestamptz ELSE NULL END,
    p_latitude => CASE WHEN p_payload ? 'latitude' AND NULLIF(p_payload->>'latitude', '') IS NOT NULL THEN (p_payload->>'latitude')::double precision ELSE NULL END,
    p_longitude => CASE WHEN p_payload ? 'longitude' AND NULLIF(p_payload->>'longitude', '') IS NOT NULL THEN (p_payload->>'longitude')::double precision ELSE NULL END,
    p_visit_frequency => p_payload->>'visit_frequency',
    p_visit_days => CASE WHEN p_payload ? 'visit_days' AND p_payload->'visit_days' IS NOT NULL AND jsonb_typeof(p_payload->'visit_days') = 'array' THEN p_payload->'visit_days' ELSE NULL END,
    p_notes => p_payload->>'notes',
    p_last_visit_at => CASE WHEN p_payload ? 'last_visit_at' AND NULLIF(p_payload->>'last_visit_at', '') IS NOT NULL THEN (p_payload->>'last_visit_at')::timestamptz ELSE NULL END,
    p_last_visit_outcome => p_payload->>'last_visit_outcome',
    p_vendeur_code => p_payload->>'vendeur_code',
    p_agency_code => p_payload->>'agency_code',
    p_commerciale => p_payload->>'commerciale'
  );
  RETURN v_id;
END;
$$;

-- 7. RPC: pos_sync_visit
CREATE OR REPLACE FUNCTION public.pos_sync_visit(p_payload JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_client_uuid UUID;
  v_visit_uuid UUID := GEN_RANDOM_UUID();
  v_visited_at TIMESTAMPTZ := COALESCE(NULLIF(p_payload->>'visited_at', '')::timestamptz, TIMEZONE('utc'::TEXT, NOW()));
  v_lat NUMERIC := CASE WHEN p_payload ? 'gps_lat' AND NULLIF(p_payload->>'gps_lat', '') IS NOT NULL THEN (p_payload->>'gps_lat')::numeric ELSE NULL END;
  v_lng NUMERIC := CASE WHEN p_payload ? 'gps_lng' AND NULLIF(p_payload->>'gps_lng', '') IS NOT NULL THEN (p_payload->>'gps_lng')::numeric ELSE NULL END;
BEGIN
  v_client_uuid := public.fn_ensure_pos_client(
    p_ext_id => p_payload->>'client_id',
    p_code => p_payload->>'client_code',
    p_name => p_payload->>'client_name',
    p_sector => p_payload->>'secteur',
    p_latitude => v_lat::double precision,
    p_longitude => v_lng::double precision,
    p_notes => p_payload->>'reason_ar',
    p_last_visit_at => v_visited_at,
    p_last_visit_outcome => COALESCE(p_payload->>'outcome', 'NO_SALE'),
    p_vendeur_code => p_payload->>'seller_code'
  );

  INSERT INTO public.client_visits (
    id, client_id, outcome, reason_ar, gps_lat, gps_lng,
    visited_at, seller_code, client_code, client_name, secteur, distance_meters
  )
  VALUES (
    v_visit_uuid,
    v_client_uuid,
    COALESCE(p_payload->>'outcome', 'NO_SALE'),
    p_payload->>'reason_ar',
    v_lat,
    v_lng,
    v_visited_at,
    p_payload->>'seller_code',
    p_payload->>'client_code',
    p_payload->>'client_name',
    p_payload->>'secteur',
    COALESCE((p_payload->>'distance_meters')::integer, 0)
  );

  INSERT INTO public.pos_field_operations (id, op_type, seller_code, client_code, amount, payload, created_at)
  VALUES (
    'VIS-' || COALESCE(p_payload->>'client_code', p_payload->>'client_id', 'CLI') || '-' || EXTRACT(EPOCH FROM v_visited_at)::bigint::text,
    'VISIT',
    p_payload->>'seller_code',
    COALESCE(p_payload->>'client_code', p_payload->>'client_id'),
    0,
    p_payload,
    v_visited_at
  )
  ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload;

  RETURN v_visit_uuid;
END;
$$;

-- 8. RPC: pos_sync_sale (full relational persistence + pos_field_operations mirror)
CREATE OR REPLACE FUNCTION public.pos_sync_sale(p_payload JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_sale_uuid UUID;
  v_client_uuid UUID;
  v_ext_id TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'external_id', '')), '');
  v_invoice_no TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'invoice_number', '')), '');
  v_created_at TIMESTAMPTZ := COALESCE(NULLIF(p_payload->>'created_at', '')::timestamptz, TIMEZONE('utc'::TEXT, NOW()));
  v_seller_code TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'seller_code', '')), '');
  v_total NUMERIC := COALESCE((p_payload->>'total')::numeric, 0);
  v_gross NUMERIC := COALESCE((p_payload->>'gross_total')::numeric, v_total);
  v_reg NUMERIC := COALESCE((p_payload->>'reg_amount')::numeric, 0);
  v_due NUMERIC := GREATEST(0, v_total - v_reg);
  v_pm TEXT := CASE LOWER(BTRIM(COALESCE(p_payload->>'payment_method', 'espece')))
    WHEN 'cash' THEN 'ESPECE'
    WHEN 'espece' THEN 'ESPECE'
    WHEN 'check' THEN 'CHEQ/EFF'
    WHEN 'cheque' THEN 'CHEQ/EFF'
    WHEN 'cheq/eff' THEN 'CHEQ/EFF'
    WHEN 'credit' THEN 'CREDIT'
    ELSE UPPER(BTRIM(COALESCE(p_payload->>'payment_method', 'ESPECE')))
  END;
  v_item JSONB;
  v_prod_uuid UUID;
  v_qty NUMERIC;
  v_pu NUMERIC;
  v_line_total NUMERIC;
BEGIN
  IF v_invoice_no IS NULL THEN
    v_invoice_no := 'BL-' || EXTRACT(EPOCH FROM v_created_at)::bigint::text;
  END IF;

  -- Check idempotency if already synced
  SELECT id INTO v_sale_uuid FROM public.sales
  WHERE (v_ext_id IS NOT NULL AND external_id = v_ext_id)
     OR invoice_number = v_invoice_no
  LIMIT 1;

  v_client_uuid := public.fn_ensure_pos_client(
    p_ext_id => p_payload->>'client_id',
    p_code => COALESCE(NULLIF(p_payload->>'client_code', ''), CASE WHEN p_payload->>'client_id' = 'divers' THEN '999' ELSE p_payload->>'client_id' END),
    p_name => p_payload->>'client_name',
    p_balance => CASE WHEN p_payload ? 'client_balance' AND p_payload->>'client_balance' IS NOT NULL THEN (p_payload->>'client_balance')::numeric ELSE NULL END,
    p_last_visit_at => v_created_at,
    p_last_visit_outcome => 'SALE',
    p_vendeur_code => v_seller_code
  );

  IF v_sale_uuid IS NULL THEN
    v_sale_uuid := GEN_RANDOM_UUID();
    INSERT INTO public.sales (
      id, client_id, seller_code, client_code, client_name,
      invoice_number, external_id, total, total_amount, final_amount,
      gross_total, exchange_total, exchange_items,
      discount, discount_amount, reg_amount, payment_method,
      check_number, due_date, casiers_delivered, casiers_returned,
      status, created_at, sale_date
    )
    VALUES (
      v_sale_uuid,
      v_client_uuid,
      v_seller_code,
      COALESCE(p_payload->>'client_code', '999'),
      COALESCE(p_payload->>'client_name', 'Client Comptoir'),
      v_invoice_no,
      COALESCE(v_ext_id, v_invoice_no),
      v_total,
      v_gross,
      v_total,
      v_gross,
      COALESCE((p_payload->>'exchange_total')::numeric, 0),
      COALESCE(p_payload->'exchange_items', '[]'::jsonb),
      COALESCE((p_payload->>'discount')::numeric, 0),
      COALESCE((p_payload->>'discount')::numeric, 0),
      v_reg,
      v_pm,
      NULLIF(p_payload->>'check_number', ''),
      CASE WHEN NULLIF(p_payload->>'due_date', '') IS NOT NULL THEN (p_payload->>'due_date')::date ELSE NULL END,
      COALESCE((p_payload->>'casiers_delivered')::integer, 0),
      COALESCE((p_payload->>'casiers_returned')::integer, 0),
      COALESCE(p_payload->>'status', 'validated'),
      v_created_at,
      v_created_at
    );

    FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'items', '[]'::jsonb)) LOOP
      v_qty := COALESCE((v_item->>'quantity')::numeric, (v_item->>'qte')::numeric, 0);
      v_pu := COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'prix')::numeric, 0);
      v_line_total := COALESCE((v_item->>'totalLine')::numeric, (v_item->>'total')::numeric, v_qty * v_pu);
      IF v_qty > 0 THEN
        v_prod_uuid := public.fn_ensure_pos_product(
          COALESCE(v_item->>'code', v_item->>'productId', 'ART'),
          v_item->>'designation',
          v_pu,
          v_item->>'ref'
        );

        INSERT INTO public.sale_items (sale_id, product_id, quantity, unit_price, discount, total)
        VALUES (v_sale_uuid, v_prod_uuid, v_qty, v_pu, COALESCE((v_item->>'discount')::numeric, 0), v_line_total);

        INSERT INTO public.stock_movements (product_id, seller_code, change, reason, reference_id, external_id)
        VALUES (v_prod_uuid, v_seller_code, -v_qty, 'POS_SALE ' || v_invoice_no, v_sale_uuid, v_invoice_no || '-' || v_prod_uuid::text)
        ON CONFLICT (external_id) WHERE external_id IS NOT NULL AND external_id <> '' DO NOTHING;

        IF v_seller_code IS NOT NULL THEN
          UPDATE public.truck_inventory
          SET stock = GREATEST(0, stock - v_qty), updated_at = TIMEZONE('utc'::TEXT, NOW())
          WHERE seller_code = v_seller_code AND product_id = v_prod_uuid;
        END IF;
      END IF;
    END LOOP;

    IF v_due > 0 AND NOT (p_payload ? 'client_balance' AND p_payload->>'client_balance' IS NOT NULL) THEN
      UPDATE public.clients SET balance = COALESCE(balance, 0) + v_due WHERE id = v_client_uuid;
    END IF;
  END IF;

  INSERT INTO public.pos_field_operations (id, op_type, seller_code, client_code, amount, payload, created_at)
  VALUES (v_invoice_no, 'SALE', v_seller_code, COALESCE(p_payload->>'client_code', '999'), v_total, p_payload, v_created_at)
  ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, amount = EXCLUDED.amount;

  RETURN v_sale_uuid;
END;
$$;

-- 9. RPC: pos_cancel_sale
CREATE OR REPLACE FUNCTION public.pos_cancel_sale(p_payload JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_ref TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'invoice_number', p_payload->>'sale_id', '')), '');
  v_reason TEXT := COALESCE(p_payload->>'reason', 'Annulation BL');
BEGIN
  IF v_ref IS NULL THEN RETURN FALSE; END IF;

  UPDATE public.sales
  SET status = 'cancelled', cancel_reason = v_reason
  WHERE invoice_number = v_ref OR external_id = v_ref OR id::text = v_ref;

  INSERT INTO public.pos_field_operations (id, op_type, seller_code, client_code, amount, payload, created_at)
  VALUES (
    'CANCEL-' || v_ref,
    'SALE_CANCEL',
    p_payload->>'seller_code',
    p_payload->>'client_code',
    COALESCE((p_payload->>'amount')::numeric, 0),
    p_payload,
    TIMEZONE('utc'::TEXT, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload;

  RETURN TRUE;
END;
$$;

-- 10. RPC: pos_sync_payment (Quittance / Recouvrement -> clients, payments, financial_movements, pos_field_operations)
CREATE OR REPLACE FUNCTION public.pos_sync_payment(p_payload JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_client_uuid UUID;
  v_pay_uuid UUID := GEN_RANDOM_UUID();
  v_ext_id TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'receipt_number', p_payload->>'id', '')), '');
  v_amount NUMERIC := COALESCE((p_payload->>'amount')::numeric, 0);
  v_created_at TIMESTAMPTZ := COALESCE(NULLIF(p_payload->>'created_at', '')::timestamptz, TIMEZONE('utc'::TEXT, NOW()));
BEGIN
  v_client_uuid := public.fn_ensure_pos_client(
    p_ext_id => p_payload->>'client_id',
    p_code => COALESCE(NULLIF(p_payload->>'client_code', ''), p_payload->>'client_id'),
    p_name => p_payload->>'client_name',
    p_balance => CASE WHEN p_payload ? 'new_balance' AND p_payload->>'new_balance' IS NOT NULL THEN (p_payload->>'new_balance')::numeric ELSE NULL END,
    p_vendeur_code => p_payload->>'seller_code'
  );

  INSERT INTO public.payments (id, client_id, seller_code, client_code, amount, payment_method, check_number, description, date, external_id)
  VALUES (
    v_pay_uuid,
    v_client_uuid,
    p_payload->>'seller_code',
    COALESCE(p_payload->>'client_code', p_payload->>'client_id'),
    v_amount,
    p_payload->>'payment_method',
    p_payload->>'check_number',
    p_payload->>'description',
    v_created_at,
    v_ext_id
  )
  ON CONFLICT (external_id) WHERE external_id IS NOT NULL AND external_id <> '' DO NOTHING;

  INSERT INTO public.financial_movements (id, type, amount, description, seller_code, reference_id, reference_type, date, external_id)
  VALUES (
    GEN_RANDOM_UUID(),
    'payment',
    v_amount,
    COALESCE(p_payload->>'description', 'Encaissement POS'),
    p_payload->>'seller_code',
    v_pay_uuid,
    'payment',
    v_created_at,
    CASE WHEN v_ext_id IS NOT NULL THEN 'FIN-' || v_ext_id ELSE NULL END
  )
  ON CONFLICT (external_id) WHERE external_id IS NOT NULL AND external_id <> '' DO NOTHING;

  INSERT INTO public.pos_field_operations (id, op_type, seller_code, client_code, amount, payload, created_at)
  VALUES (
    COALESCE(v_ext_id, 'QUITT-' || EXTRACT(EPOCH FROM v_created_at)::bigint::text),
    'QUITTANCE',
    p_payload->>'seller_code',
    COALESCE(p_payload->>'client_code', p_payload->>'client_id'),
    v_amount,
    p_payload,
    v_created_at
  )
  ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, amount = EXCLUDED.amount;

  RETURN v_pay_uuid;
END;
$$;

-- 11. RPC: pos_sync_operation (EXPENSE, RETURN, EXCHANGE, TRANSFER, CHARGEMENT, DECHARGEMENT, CLOTURE_Z, CRATES, ODOMETER, LOADING_REQUEST, MDF_AUDIT)
CREATE OR REPLACE FUNCTION public.pos_sync_operation(p_op JSONB)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_id TEXT := NULLIF(BTRIM(COALESCE(p_op->>'id', '')), '');
  v_op_type TEXT := UPPER(BTRIM(COALESCE(p_op->>'opType', p_op->>'op_type', 'OPERATION')));
  v_seller_code TEXT := NULLIF(BTRIM(COALESCE(p_op->>'sellerCode', p_op->>'seller_code', '')), '');
  v_client_code TEXT := NULLIF(BTRIM(COALESCE(p_op->>'clientCode', p_op->>'client_code', '')), '');
  v_amount NUMERIC := COALESCE((p_op->>'amount')::numeric, 0);
  v_created_at TIMESTAMPTZ := COALESCE(NULLIF(p_op->>'createdAt', '')::timestamptz, NULLIF(p_op->>'created_at', '')::timestamptz, TIMEZONE('utc'::TEXT, NOW()));
  v_date DATE := COALESCE(NULLIF(p_op->>'date', '')::date, (v_created_at AT TIME ZONE 'UTC')::date);
  v_payload JSONB := COALESCE(p_op->'payload', p_op);
  v_kv RECORD;
  v_prod_uuid UUID;
BEGIN
  IF v_id IS NULL THEN
    v_id := v_op_type || '-' || EXTRACT(EPOCH FROM v_created_at)::bigint::text;
  END IF;

  INSERT INTO public.pos_field_operations (id, op_type, seller_code, seller_id, client_code, amount, payload, created_at)
  VALUES (
    v_id,
    v_op_type,
    v_seller_code,
    COALESCE(p_op->>'sellerId', p_op->>'seller_id'),
    v_client_code,
    v_amount,
    p_op,
    v_created_at
  )
  ON CONFLICT (id) DO UPDATE
    SET op_type = EXCLUDED.op_type,
        seller_code = COALESCE(EXCLUDED.seller_code, public.pos_field_operations.seller_code),
        client_code = COALESCE(EXCLUDED.client_code, public.pos_field_operations.client_code),
        amount = EXCLUDED.amount,
        payload = EXCLUDED.payload;

  IF v_op_type = 'EXPENSE' THEN
    INSERT INTO public.expenses (seller_code, category, amount, date, description, approved, external_id, created_at)
    VALUES (
      v_seller_code,
      COALESCE(p_op->>'category', 'Autre'),
      v_amount,
      v_date,
      COALESCE(p_op->>'label', p_op->>'description'),
      FALSE,
      v_id,
      v_created_at
    )
    ON CONFLICT (external_id) WHERE external_id IS NOT NULL AND external_id <> '' DO NOTHING;

    INSERT INTO public.financial_movements (type, amount, description, seller_code, reference_type, date, external_id)
    VALUES (
      'expense',
      -ABS(v_amount),
      COALESCE(p_op->>'label', p_op->>'category', 'Dépense POS'),
      v_seller_code,
      'expense',
      v_created_at,
      'FIN-' || v_id
    )
    ON CONFLICT (external_id) WHERE external_id IS NOT NULL AND external_id <> '' DO NOTHING;
  ELSIF v_op_type = 'CLOTURE_Z' THEN
    INSERT INTO public.f16_clotures_vendeurs (
      id, seller_code, seller_name, date_cloture, mode,
      expected_cash, actual_cash, cheques_total, credit_total,
      expenses_total, ecart_caisse, payload, created_at
    )
    VALUES (
      v_id,
      COALESCE(v_seller_code, '105'),
      COALESCE(p_op->>'sellerName', 'Vendeur'),
      COALESCE(p_op->>'date', v_date::text),
      'pos_ticket_z',
      COALESCE((v_payload->>'netCashToDeliver')::numeric, (v_payload->>'cashCollected')::numeric, 0),
      COALESCE((v_payload->>'actualCash')::numeric, v_amount),
      COALESCE((v_payload->>'cheques')::numeric, 0),
      COALESCE((v_payload->>'creditsGranted')::numeric, 0),
      COALESCE((v_payload->>'dailyExpenses')::numeric, 0),
      COALESCE((v_payload->>'discrepancy')::numeric, 0),
      p_op,
      v_created_at
    )
    ON CONFLICT (id) DO UPDATE
      SET actual_cash = EXCLUDED.actual_cash,
          expected_cash = EXCLUDED.expected_cash,
          ecart_caisse = EXCLUDED.ecart_caisse,
          payload = EXCLUDED.payload;
  ELSIF v_op_type IN ('CHARGEMENT', 'DECHARGEMENT') AND v_seller_code IS NOT NULL AND jsonb_typeof(v_payload->'counts') = 'object' THEN
    FOR v_kv IN SELECT key, value FROM jsonb_each_text(v_payload->'counts') LOOP
      v_prod_uuid := public.fn_ensure_pos_product(v_kv.key, NULL, 0, NULL);
      INSERT INTO public.truck_inventory (seller_code, product_id, stock, quantity, movement_type, notes, updated_at)
      VALUES (
        v_seller_code,
        v_prod_uuid,
        GREATEST(0, COALESCE(v_kv.value::numeric, 0)),
        GREATEST(0, COALESCE(v_kv.value::numeric, 0)),
        v_op_type,
        COALESCE(p_op->>'label', v_op_type),
        v_created_at
      )
      ON CONFLICT (seller_code, product_id) WHERE seller_code IS NOT NULL AND product_id IS NOT NULL DO UPDATE
        SET stock = EXCLUDED.stock,
            quantity = EXCLUDED.quantity,
            movement_type = EXCLUDED.movement_type,
            notes = EXCLUDED.notes,
            updated_at = EXCLUDED.updated_at;
    END LOOP;
  END IF;

  RETURN v_id;
END;
$$;

-- 12. RPC: pos_sync_sectors (sync sectors & owner schedule affectations)
CREATE OR REPLACE FUNCTION public.pos_sync_sectors(p_owner_code TEXT, p_rows JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_row JSONB;
  v_sec_name TEXT;
  v_sec_code TEXT;
  v_days INTEGER[];
  v_count INTEGER := 0;
BEGIN
  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) LOOP
    v_sec_name := NULLIF(BTRIM(COALESCE(v_row->>'secteur', v_row->>'name', '')), '');
    IF v_sec_name IS NULL THEN CONTINUE; END IF;

    v_sec_code := TRIM(BOTH '_' FROM UPPER(REGEXP_REPLACE(LEFT(v_sec_name, 24), '[^A-Za-z0-9]+', '_', 'g')));
    v_sec_code := COALESCE(NULLIF(v_sec_code, ''), 'SEC') || '_' || UPPER(SUBSTR(MD5(v_sec_name), 1, 6));

    v_days := ARRAY[]::INTEGER[];
    IF COALESCE((v_row->>'lundi')::boolean, FALSE) THEN v_days := v_days || 1; END IF;
    IF COALESCE((v_row->>'mardi')::boolean, FALSE) THEN v_days := v_days || 2; END IF;
    IF COALESCE((v_row->>'mercredi')::boolean, FALSE) THEN v_days := v_days || 3; END IF;
    IF COALESCE((v_row->>'jeudi')::boolean, FALSE) THEN v_days := v_days || 4; END IF;
    IF COALESCE((v_row->>'vendredi')::boolean, FALSE) THEN v_days := v_days || 5; END IF;
    IF COALESCE((v_row->>'samedi')::boolean, FALSE) THEN v_days := v_days || 6; END IF;
    IF COALESCE((v_row->>'dimanche')::boolean, FALSE) THEN v_days := v_days || 7; END IF;

    INSERT INTO public.sectors (code, name, visit_frequency, visit_days, updated_at)
    VALUES (
      v_sec_code,
      v_sec_name,
      CASE WHEN CARDINALITY(v_days) > 0 THEN 'CUSTOM_DAYS' ELSE 'WEEKLY' END,
      v_days,
      TIMEZONE('utc'::TEXT, NOW())
    )
    ON CONFLICT (code) WHERE code IS NOT NULL AND code <> '' DO UPDATE
      SET name = EXCLUDED.name,
          visit_days = EXCLUDED.visit_days,
          visit_frequency = EXCLUDED.visit_frequency,
          updated_at = TIMEZONE('utc'::TEXT, NOW());

    IF NULLIF(BTRIM(COALESCE(p_owner_code, '')), '') IS NOT NULL THEN
      INSERT INTO public.affectations (view_type, owner_code, target_code, is_affected, extra, updated_at)
      VALUES (
        'sector_schedule',
        BTRIM(p_owner_code),
        v_sec_name,
        TRUE,
        v_row,
        TIMEZONE('utc'::TEXT, NOW())
      )
      ON CONFLICT (view_type, owner_code, target_code) DO UPDATE
        SET is_affected = TRUE,
            extra = EXCLUDED.extra,
            updated_at = TIMEZONE('utc'::TEXT, NOW());
    END IF;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 13. RPC: pos_sync_affectations
CREATE OR REPLACE FUNCTION public.pos_sync_affectations(p_view_type TEXT, p_owner_code TEXT, p_map JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_kv RECORD;
  v_count INTEGER := 0;
BEGIN
  IF NULLIF(BTRIM(COALESCE(p_owner_code, '')), '') IS NULL OR jsonb_typeof(p_map) <> 'object' THEN
    RETURN 0;
  END IF;

  FOR v_kv IN SELECT key, value FROM jsonb_each(p_map) LOOP
    INSERT INTO public.affectations (view_type, owner_code, target_code, is_affected, updated_at)
    VALUES (
      COALESCE(NULLIF(BTRIM(p_view_type), ''), 'clients'),
      BTRIM(p_owner_code),
      v_kv.key,
      COALESCE((v_kv.value)::boolean, FALSE),
      TIMEZONE('utc'::TEXT, NOW())
    )
    ON CONFLICT (view_type, owner_code, target_code) DO UPDATE
      SET is_affected = EXCLUDED.is_affected,
          updated_at = TIMEZONE('utc'::TEXT, NOW());
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 14. Grant execute on sync RPCs + update RLS policies so POS & Desktop anon clients can read & mirror cleanly
GRANT EXECUTE ON FUNCTION public.fn_ensure_pos_client TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_ensure_pos_product TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_client(JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_visit(JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_sale(JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_cancel_sale(JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_payment(JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_operation(JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_sectors(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_sync_affectations(TEXT, TEXT, JSONB) TO anon, authenticated;

CREATE POLICY "Anon read affectations" ON public.affectations FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read client_visits" ON public.client_visits FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read expenses" ON public.expenses FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read payments" ON public.payments FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read financial_movements" ON public.financial_movements FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read truck_inventory" ON public.truck_inventory FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read stock_movements" ON public.stock_movements FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read pos_field_operations" ON public.pos_field_operations FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read f16_clotures_vendeurs" ON public.f16_clotures_vendeurs FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read rrecup_carryovers" ON public.rrecup_carryovers FOR SELECT TO anon USING (true);
CREATE POLICY "Anon read h15_daily_stock_situations" ON public.h15_daily_stock_situations FOR SELECT TO anon USING (true);

CREATE POLICY "POS sync insert affectations" ON public.affectations FOR INSERT TO anon WITH CHECK (length(trim(owner_code)) > 0);
CREATE POLICY "POS sync update affectations" ON public.affectations FOR UPDATE TO anon USING (length(trim(owner_code)) > 0) WITH CHECK (length(trim(owner_code)) > 0);
CREATE POLICY "POS sync insert sectors" ON public.sectors FOR INSERT TO anon WITH CHECK (length(trim(name)) > 0);
CREATE POLICY "POS sync update sectors" ON public.sectors FOR UPDATE TO anon USING (length(trim(name)) > 0) WITH CHECK (length(trim(name)) > 0);
CREATE POLICY "POS sync insert agencies" ON public.agencies FOR INSERT TO anon WITH CHECK (length(trim(code)) > 0);
CREATE POLICY "POS sync update agencies" ON public.agencies FOR UPDATE TO anon USING (length(trim(code)) > 0) WITH CHECK (length(trim(code)) > 0);
CREATE POLICY "POS sync insert client_visits" ON public.client_visits FOR INSERT TO anon WITH CHECK (client_id IS NOT NULL);
CREATE POLICY "POS sync insert expenses" ON public.expenses FOR INSERT TO anon WITH CHECK (amount >= 0);
CREATE POLICY "POS sync insert payments" ON public.payments FOR INSERT TO anon WITH CHECK (client_id IS NOT NULL AND amount >= 0);
CREATE POLICY "POS sync insert financial_movements" ON public.financial_movements FOR INSERT TO anon WITH CHECK (length(trim(type)) > 0);
CREATE POLICY "POS sync insert stock_movements" ON public.stock_movements FOR INSERT TO anon WITH CHECK (product_id IS NOT NULL);
CREATE POLICY "POS sync insert truck_inventory" ON public.truck_inventory FOR INSERT TO anon WITH CHECK (product_id IS NOT NULL);
CREATE POLICY "POS sync update truck_inventory" ON public.truck_inventory FOR UPDATE TO anon USING (product_id IS NOT NULL) WITH CHECK (product_id IS NOT NULL);
CREATE POLICY "POS sync insert pos_field_operations" ON public.pos_field_operations FOR INSERT TO anon WITH CHECK (length(trim(id)) > 0 AND length(trim(op_type)) > 0);
CREATE POLICY "POS sync update pos_field_operations" ON public.pos_field_operations FOR UPDATE TO anon USING (length(trim(id)) > 0) WITH CHECK (length(trim(id)) > 0 AND length(trim(op_type)) > 0);
CREATE POLICY "POS sync insert f16_clotures_vendeurs" ON public.f16_clotures_vendeurs FOR INSERT TO anon WITH CHECK (length(trim(id)) > 0);
CREATE POLICY "POS sync update f16_clotures_vendeurs" ON public.f16_clotures_vendeurs FOR UPDATE TO anon USING (length(trim(id)) > 0) WITH CHECK (length(trim(id)) > 0);
CREATE POLICY "POS sync insert rrecup_carryovers" ON public.rrecup_carryovers FOR INSERT TO anon WITH CHECK (length(trim(seller_code)) > 0);
CREATE POLICY "POS sync update rrecup_carryovers" ON public.rrecup_carryovers FOR UPDATE TO anon USING (length(trim(seller_code)) > 0) WITH CHECK (length(trim(seller_code)) > 0);
CREATE POLICY "POS sync insert h15_daily_stock_situations" ON public.h15_daily_stock_situations FOR INSERT TO anon WITH CHECK (length(trim(date_iso)) > 0);
CREATE POLICY "POS sync update h15_daily_stock_situations" ON public.h15_daily_stock_situations FOR UPDATE TO anon USING (length(trim(date_iso)) > 0) WITH CHECK (length(trim(date_iso)) > 0);
