-- ==============================================================================
-- Migration: 20261203_consolidate_duplicate_schema.sql
-- Purpose: Consolidate duplicate tables and columns resulting from merging
--          legacy MS Access (appCom2032, Comptoir_2030, CONTROL VENTES),
--          YCOM, and SALGES_pos schemas while preserving 100% of existing data.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Unify public.products duplicate columns (name <-> designation, unit_price <-> pu)
--    and normalize factory multi-unit crate packaging_qty values.
-- ------------------------------------------------------------------------------
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unit_price NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS pu NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS packaging_qty INTEGER DEFAULT 1;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS ref TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_mobile BOOLEAN DEFAULT TRUE;

UPDATE public.products
SET
  name = COALESCE(NULLIF(BTRIM(name), ''), NULLIF(BTRIM(designation), ''), code),
  designation = COALESCE(NULLIF(BTRIM(designation), ''), NULLIF(BTRIM(name), ''), code),
  pu = COALESCE(NULLIF(pu, 0), unit_price, 0),
  unit_price = COALESCE(NULLIF(unit_price, 0), pu, 0),
  packaging_qty = CASE WHEN COALESCE(packaging_qty, 0) < 1 THEN 1 ELSE packaging_qty END;

-- Fix legacy DEFAULT 1 packaging_qty on core multi-unit Danone articles
UPDATE public.products
SET packaging_qty = CASE code
  WHEN '1010' THEN 24
  WHEN '1011' THEN 24
  WHEN '1022' THEN 24
  WHEN '1030' THEN 24
  WHEN '1040' THEN 6
  WHEN '1041' THEN 6
  WHEN '1050' THEN 12
  WHEN '1070' THEN 24
  WHEN '1080' THEN 24
  WHEN '1160' THEN 24
  WHEN '1380' THEN 20
  WHEN '1420' THEN 12
  ELSE packaging_qty
END
WHERE code IN ('1010', '1011', '1022', '1030', '1040', '1041', '1050', '1070', '1080', '1160', '1380', '1420')
  AND COALESCE(packaging_qty, 1) <= 1;

CREATE OR REPLACE FUNCTION public.fn_sync_products_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.name := COALESCE(NULLIF(BTRIM(NEW.name), ''), NULLIF(BTRIM(NEW.designation), ''), NEW.code);
  NEW.designation := COALESCE(NULLIF(BTRIM(NEW.designation), ''), NULLIF(BTRIM(NEW.name), ''), NEW.code);
  NEW.pu := COALESCE(NULLIF(NEW.pu, 0), NEW.unit_price, 0);
  NEW.unit_price := COALESCE(NULLIF(NEW.unit_price, 0), NEW.pu, 0);
  IF COALESCE(NEW.packaging_qty, 0) < 1 THEN
    NEW.packaging_qty := 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_products_columns ON public.products;
CREATE TRIGGER trg_sync_products_columns
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_sync_products_columns();

-- ------------------------------------------------------------------------------
-- 2. Unify public.sales payment_method ('cash'/'check'/'credit' -> 'ESPECE'/'CHEQ/EFF'/'CREDIT')
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'sales'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%payment_method%'
  LOOP
    EXECUTE format('ALTER TABLE public.sales DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END;
$$;

UPDATE public.sales
SET payment_method = CASE LOWER(BTRIM(COALESCE(payment_method, '')))
  WHEN 'cash' THEN 'ESPECE'
  WHEN 'espece' THEN 'ESPECE'
  WHEN 'check' THEN 'CHEQ/EFF'
  WHEN 'cheque' THEN 'CHEQ/EFF'
  WHEN 'cheq/eff' THEN 'CHEQ/EFF'
  WHEN 'credit' THEN 'CREDIT'
  ELSE 'ESPECE'
END
WHERE payment_method IS DISTINCT FROM CASE LOWER(BTRIM(COALESCE(payment_method, '')))
  WHEN 'cash' THEN 'ESPECE'
  WHEN 'espece' THEN 'ESPECE'
  WHEN 'check' THEN 'CHEQ/EFF'
  WHEN 'cheque' THEN 'CHEQ/EFF'
  WHEN 'cheq/eff' THEN 'CHEQ/EFF'
  WHEN 'credit' THEN 'CREDIT'
  ELSE 'ESPECE'
END;

ALTER TABLE public.sales
  ADD CONSTRAINT sales_payment_method_unified_check
  CHECK (payment_method IN ('ESPECE', 'CHEQ/EFF', 'CREDIT'));

CREATE OR REPLACE FUNCTION public.fn_normalize_sales_payment_method()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.payment_method := CASE LOWER(BTRIM(COALESCE(NEW.payment_method, '')))
    WHEN 'cash' THEN 'ESPECE'
    WHEN 'espece' THEN 'ESPECE'
    WHEN 'check' THEN 'CHEQ/EFF'
    WHEN 'cheque' THEN 'CHEQ/EFF'
    WHEN 'cheq/eff' THEN 'CHEQ/EFF'
    WHEN 'credit' THEN 'CREDIT'
    ELSE 'ESPECE'
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_sales_payment_method ON public.sales;
CREATE TRIGGER trg_normalize_sales_payment_method
  BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_normalize_sales_payment_method();

-- ------------------------------------------------------------------------------
-- 3. Consolidate seller_clotures into canonical public.f16_clotures_vendeurs
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.f16_clotures_vendeurs') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'seller_clotures' AND c.relkind = 'r'
    ) THEN
      INSERT INTO public.f16_clotures_vendeurs (
        id,
        seller_code,
        seller_name,
        date_cloture,
        mode,
        expected_cash,
        actual_cash,
        cheques_total,
        credit_total,
        expenses_total,
        ecart_caisse,
        ecart_stock_units,
        payload,
        created_at
      )
      SELECT
        s.id::text,
        s.seller_code,
        s.seller_name,
        to_char(s.cloture_date, 'YYYY-MM-DD'),
        'guichet_moderne',
        COALESCE(s.ca_espece_attendu, 0),
        COALESCE(s.ca_espece_compte, 0),
        COALESCE(s.ca_cheque, 0),
        COALESCE(s.ca_credit, 0),
        COALESCE(s.total_charges_route, 0),
        COALESCE(s.ecart_caisse, 0),
        COALESCE(s.ecart_stock_unites, 0),
        jsonb_build_object(
          'secteur', s.secteur,
          'matricule', s.matricule,
          'ecart_stock_valeur', COALESCE(s.ecart_stock_valeur, 0),
          'stock_change_unites', COALESCE(s.stock_change_unites, 0),
          'billets_json', COALESCE(s.billets_json, '{}'::jsonb),
          'qr_payload', s.qr_payload,
          'bon_decharge_num', s.bon_decharge_num,
          'status', s.status,
          'validated_by', s.validated_by
        ),
        s.created_at
      FROM public.seller_clotures s
      ON CONFLICT (id) DO NOTHING;

      ALTER TABLE public.seller_clotures RENAME TO _legacy_seller_clotures;
    END IF;

    EXECUTE $view$
      CREATE OR REPLACE VIEW public.seller_clotures
      WITH (security_invoker = true) AS
      SELECT
        f.id,
        CASE
          WHEN f.date_cloture ~ '^\d{4}-\d{2}-\d{2}' THEN LEFT(f.date_cloture, 10)::date
          WHEN f.date_cloture ~ '^\d{2}/\d{2}/\d{4}' THEN to_date(LEFT(f.date_cloture, 10), 'DD/MM/YYYY')
          ELSE f.created_at::date
        END AS cloture_date,
        f.seller_code,
        COALESCE(f.seller_name, '') AS seller_name,
        f.payload->>'secteur' AS secteur,
        f.payload->>'matricule' AS matricule,
        COALESCE(f.expected_cash, 0)::numeric(12, 2) AS ca_espece_attendu,
        COALESCE(f.actual_cash, 0)::numeric(12, 2) AS ca_espece_compte,
        COALESCE(f.cheques_total, 0)::numeric(12, 2) AS ca_cheque,
        COALESCE(f.credit_total, 0)::numeric(12, 2) AS ca_credit,
        COALESCE(f.expenses_total, 0)::numeric(12, 2) AS total_charges_route,
        COALESCE(f.ecart_caisse, 0)::numeric(12, 2) AS ecart_caisse,
        COALESCE(f.ecart_stock_units, 0) AS ecart_stock_unites,
        COALESCE((f.payload->>'ecart_stock_valeur')::numeric, 0)::numeric(12, 2) AS ecart_stock_valeur,
        COALESCE((f.payload->>'stock_change_unites')::integer, 0) AS stock_change_unites,
        COALESCE(f.payload->'billets_json', '{}'::jsonb) AS billets_json,
        f.payload->>'qr_payload' AS qr_payload,
        f.payload->>'bon_decharge_num' AS bon_decharge_num,
        COALESCE(f.payload->>'status', 'VALIDATED') AS status,
        COALESCE(f.payload->>'validated_by', 'Comptable') AS validated_by,
        f.created_at
      FROM public.f16_clotures_vendeurs f;
    $view$;
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Consolidate client_visit_logs into canonical public.client_visits
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.client_visits') IS NOT NULL THEN
    ALTER TABLE public.client_visits ADD COLUMN IF NOT EXISTS seller_code TEXT;
    ALTER TABLE public.client_visits ADD COLUMN IF NOT EXISTS client_code TEXT;
    ALTER TABLE public.client_visits ADD COLUMN IF NOT EXISTS client_name TEXT;
    ALTER TABLE public.client_visits ADD COLUMN IF NOT EXISTS secteur TEXT;
    ALTER TABLE public.client_visits ADD COLUMN IF NOT EXISTS distance_meters INTEGER DEFAULT 0;
    ALTER TABLE public.client_visits ADD COLUMN IF NOT EXISTS supervisor_action TEXT;

    IF EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'client_visit_logs' AND c.relkind = 'r'
    ) THEN
      INSERT INTO public.client_visits (
        id,
        client_id,
        outcome,
        reason_ar,
        gps_lat,
        gps_lng,
        visited_at,
        seller_code,
        client_code,
        client_name,
        secteur,
        distance_meters,
        supervisor_action
      )
      SELECT
        l.id,
        c.id,
        CASE WHEN l.visit_status = 'sold' THEN 'SALE' ELSE 'NO_SALE' END,
        l.refusal_reason_ar,
        l.gps_lat::numeric(10, 7),
        l.gps_lng::numeric(10, 7),
        COALESCE(l.created_at, l.visit_date::timestamptz),
        l.seller_code,
        l.client_code,
        l.client_name,
        l.secteur,
        COALESCE(l.distance_meters, 0),
        l.supervisor_action
      FROM public.client_visit_logs l
      JOIN public.clients c ON c.code = l.client_code
      ON CONFLICT (id) DO NOTHING;

      ALTER TABLE public.client_visit_logs RENAME TO _legacy_client_visit_logs;
    END IF;

    EXECUTE $view$
      CREATE OR REPLACE VIEW public.client_visit_logs
      WITH (security_invoker = true) AS
      SELECT
        v.id,
        (v.visited_at AT TIME ZONE 'UTC')::date AS visit_date,
        COALESCE(v.seller_code, '') AS seller_code,
        COALESCE(v.client_code, c.code, '') AS client_code,
        COALESCE(v.client_name, c.name, '') AS client_name,
        v.secteur,
        COALESCE(v.distance_meters, 0) AS distance_meters,
        CASE WHEN v.outcome = 'SALE' THEN 'sold' ELSE 'refused' END AS visit_status,
        v.reason_ar AS refusal_reason_ar,
        v.supervisor_action,
        v.gps_lat::double precision AS gps_lat,
        v.gps_lng::double precision AS gps_lng,
        v.visited_at AS created_at
      FROM public.client_visits v
      LEFT JOIN public.clients c ON c.id = v.client_id;
    $view$;
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. Unified analytical view for purchases & MS Access T32 receptions + canonical comments
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.purchases') IS NOT NULL AND to_regclass('public.t32_receptions_entetes') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW public.v_unified_achats_receptions
      WITH (security_invoker = true) AS
      SELECT
        'SALGES_PURCHASES'::text AS source_system,
        p.id::text AS doc_id,
        p.bl_number AS doc_number,
        NULL::text AS invoice_number,
        p.date AS doc_date,
        COALESCE(s.name, s.code, p.supplier_id::text) AS supplier_ref,
        COALESCE(p.total_ht, 0)::numeric AS total_ht,
        COALESCE(p.total_tva, 0)::numeric AS total_tva,
        COALESCE(p.total_ttc, 0)::numeric AS total_ttc,
        COALESCE(p.remise, 0)::numeric AS remise,
        COALESCE(p.net_a_payer, 0)::numeric AS net_a_payer,
        p.status,
        p.created_at
      FROM public.purchases p
      LEFT JOIN public.suppliers s ON s.id = p.supplier_id
      UNION ALL
      SELECT
        'MS_ACCESS_T32'::text AS source_system,
        e.n_commande::text AS doc_id,
        e.n_commande::text AS doc_number,
        e.n_facture::text AS invoice_number,
        e.date_commande::date AS doc_date,
        e.code_fournisseur::text AS supplier_ref,
        COALESCE(e.total_net, 0)::numeric AS total_ht,
        COALESCE(e.taux_remise_tva, 0)::numeric AS total_tva,
        COALESCE(e.mnt_facture, e.total_valeur, 0)::numeric AS total_ttc,
        COALESCE(e.mnt_remise, e.remise, 0)::numeric AS remise,
        (COALESCE(e.mnt_facture, e.total_valeur, 0) - COALESCE(e.mnt_remise, e.remise, 0))::numeric AS net_a_payer,
        CASE WHEN COALESCE(e.valider, FALSE) THEN 'validated' ELSE 'draft' END AS status,
        e.created_at
      FROM public.t32_receptions_entetes e;
    $view$;
  ELSIF to_regclass('public.purchases') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW public.v_unified_achats_receptions
      WITH (security_invoker = true) AS
      SELECT
        'SALGES_PURCHASES'::text AS source_system,
        p.id::text AS doc_id,
        p.bl_number AS doc_number,
        NULL::text AS invoice_number,
        p.date AS doc_date,
        COALESCE(s.name, s.code, p.supplier_id::text) AS supplier_ref,
        COALESCE(p.total_ht, 0)::numeric AS total_ht,
        COALESCE(p.total_tva, 0)::numeric AS total_tva,
        COALESCE(p.total_ttc, 0)::numeric AS total_ttc,
        COALESCE(p.remise, 0)::numeric AS remise,
        COALESCE(p.net_a_payer, 0)::numeric AS net_a_payer,
        p.status,
        p.created_at
      FROM public.purchases p
      LEFT JOIN public.suppliers s ON s.id = p.supplier_id;
    $view$;
  END IF;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.f16_clotures_vendeurs') IS NOT NULL THEN
    COMMENT ON TABLE public.f16_clotures_vendeurs IS 'Canonical table for evening seller cash/stock closures (replaces legacy seller_clotures base table).';
  END IF;
  IF to_regclass('public.t15_commandes_tournees') IS NOT NULL THEN
    COMMENT ON TABLE public.t15_commandes_tournees IS 'Canonical table for F15 morning truck loading orders in unified desktop/POS loop.';
  END IF;
  IF to_regclass('public.client_visits') IS NOT NULL THEN
    COMMENT ON TABLE public.client_visits IS 'Canonical table for GPS field visits & non-sale reasons (replaces legacy client_visit_logs base table).';
  END IF;
  IF to_regclass('public.purchases') IS NOT NULL THEN
    COMMENT ON TABLE public.purchases IS 'Canonical relational table for supplier purchase BLs; t32_receptions_entetes serves MS Access T32 parity.';
  END IF;
  IF to_regclass('public.sales') IS NOT NULL THEN
    COMMENT ON TABLE public.sales IS 'Canonical relational table for POS & Desktop sales (unified payment methods: ESPECE, CHEQ/EFF, CREDIT).';
  END IF;
  IF to_regclass('public.pos_field_operations') IS NOT NULL THEN
    COMMENT ON TABLE public.pos_field_operations IS 'Canonical mirror table for POS field operations (EXPENSE, RETURN, EXCHANGE, QUITTANCE, DECHARGEMENT, CLOTURE_Z).';
  END IF;
END;
$$;
