-- ==============================================================================
-- Migration: 20261221_product_expiry_lots.sql
-- Purpose: Track product expiry lots (DLC / FEFO) across Frigo (H15 FRIGO) and
--          Trucks for early expiry alerts across salges-desktop and salges-pos.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.product_expiry_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code TEXT NOT NULL CHECK (length(btrim(product_code)) > 0),
  product_name TEXT NOT NULL DEFAULT '',
  family_code TEXT NOT NULL DEFAULT '',
  lot_number TEXT NOT NULL DEFAULT '',
  dlc_date DATE NOT NULL,
  quantity_units INTEGER NOT NULL DEFAULT 0 CHECK (quantity_units >= 0),
  agency_code TEXT NOT NULL DEFAULT '105',
  location_type TEXT NOT NULL DEFAULT 'FRIGO' CHECK (location_type IN ('FRIGO', 'TRUCK')),
  seller_code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DEPLETED', 'EXPIRED')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_product_expiry_lots_product_dlc
  ON public.product_expiry_lots (product_code, dlc_date ASC);

CREATE INDEX IF NOT EXISTS idx_product_expiry_lots_location_status
  ON public.product_expiry_lots (location_type, status);

CREATE INDEX IF NOT EXISTS idx_product_expiry_lots_active_dlc
  ON public.product_expiry_lots (dlc_date ASC)
  WHERE status = 'ACTIVE' AND quantity_units > 0;

CREATE OR REPLACE FUNCTION public.trg_product_expiry_lots_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_product_expiry_lots_updated_at'
      AND tgrelid = 'public.product_expiry_lots'::regclass
  ) THEN
    CREATE TRIGGER trg_product_expiry_lots_updated_at
      BEFORE UPDATE ON public.product_expiry_lots
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_product_expiry_lots_set_updated_at();
  END IF;
END;
$$;

ALTER TABLE public.product_expiry_lots ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_expiry_lots TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_expiry_lots'
      AND policyname = 'Read product_expiry_lots'
  ) THEN
    CREATE POLICY "Read product_expiry_lots"
      ON public.product_expiry_lots
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_expiry_lots'
      AND policyname = 'Insert product_expiry_lots'
  ) THEN
    CREATE POLICY "Insert product_expiry_lots"
      ON public.product_expiry_lots
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (
        length(btrim(product_code)) > 0
        AND quantity_units >= 0
        AND location_type IN ('FRIGO', 'TRUCK')
        AND status IN ('ACTIVE', 'DEPLETED', 'EXPIRED')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_expiry_lots'
      AND policyname = 'Update product_expiry_lots'
  ) THEN
    CREATE POLICY "Update product_expiry_lots"
      ON public.product_expiry_lots
      FOR UPDATE
      TO anon, authenticated
      USING (length(btrim(product_code)) > 0)
      WITH CHECK (
        length(btrim(product_code)) > 0
        AND quantity_units >= 0
        AND location_type IN ('FRIGO', 'TRUCK')
        AND status IN ('ACTIVE', 'DEPLETED', 'EXPIRED')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_expiry_lots'
      AND policyname = 'Delete product_expiry_lots'
  ) THEN
    CREATE POLICY "Delete product_expiry_lots"
      ON public.product_expiry_lots
      FOR DELETE
      TO anon, authenticated
      USING (length(btrim(product_code)) > 0);
  END IF;
END;
$$;
