-- ==============================================================================
-- Migration: 20261220_pos_sync_health.sql
-- Purpose: Track field PDA sync health heartbeats (queue counts, app version,
--          last sync timestamp, connectivity, and last error) across Vercel
--          deployments of salges-pos and salges-desktop.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.pos_sync_health (
  seller_code TEXT PRIMARY KEY CHECK (length(btrim(seller_code)) > 0),
  seller_name TEXT NOT NULL DEFAULT '',
  agency_code TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  app_build_number INTEGER NOT NULL DEFAULT 0 CHECK (app_build_number >= 0),
  pending_sales_count INTEGER NOT NULL DEFAULT 0 CHECK (pending_sales_count >= 0),
  syncing_sales_count INTEGER NOT NULL DEFAULT 0 CHECK (syncing_sales_count >= 0),
  failed_sales_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_sales_count >= 0),
  last_sync_at TIMESTAMPTZ,
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_error TEXT,
  is_online BOOLEAN NOT NULL DEFAULT true,
  device_info TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_pos_sync_health_last_heartbeat_at
  ON public.pos_sync_health (last_heartbeat_at DESC);

CREATE INDEX IF NOT EXISTS idx_pos_sync_health_agency_code
  ON public.pos_sync_health (agency_code)
  WHERE agency_code <> '';

CREATE INDEX IF NOT EXISTS idx_pos_sync_health_attention_needed
  ON public.pos_sync_health (last_heartbeat_at DESC)
  WHERE failed_sales_count > 0 OR pending_sales_count > 0;

CREATE OR REPLACE FUNCTION public.trg_pos_sync_health_set_updated_at()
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

DROP TRIGGER IF EXISTS trg_pos_sync_health_updated_at ON public.pos_sync_health;
CREATE TRIGGER trg_pos_sync_health_updated_at
  BEFORE UPDATE ON public.pos_sync_health
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_pos_sync_health_set_updated_at();

ALTER TABLE public.pos_sync_health ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.pos_sync_health TO anon, authenticated;

DROP POLICY IF EXISTS "Read pos_sync_health" ON public.pos_sync_health;
CREATE POLICY "Read pos_sync_health"
  ON public.pos_sync_health
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Insert pos_sync_health" ON public.pos_sync_health;
CREATE POLICY "Insert pos_sync_health"
  ON public.pos_sync_health
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    length(btrim(seller_code)) > 0
    AND pending_sales_count >= 0
    AND syncing_sales_count >= 0
    AND failed_sales_count >= 0
  );

DROP POLICY IF EXISTS "Update pos_sync_health" ON public.pos_sync_health;
CREATE POLICY "Update pos_sync_health"
  ON public.pos_sync_health
  FOR UPDATE
  TO anon, authenticated
  USING (length(btrim(seller_code)) > 0)
  WITH CHECK (
    length(btrim(seller_code)) > 0
    AND pending_sales_count >= 0
    AND syncing_sales_count >= 0
    AND failed_sales_count >= 0
  );
