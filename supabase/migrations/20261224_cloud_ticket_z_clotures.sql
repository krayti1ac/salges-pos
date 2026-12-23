-- 20261224_cloud_ticket_z_clotures.sql
-- Cloud Ticket Z closures: primary store for phone-to-desk Z-Ticket sync.

CREATE TABLE IF NOT EXISTS public.pos_cloud_clotures (
  id TEXT PRIMARY KEY,
  seller_code TEXT NOT NULL,
  seller_name TEXT,
  date_cloture DATE NOT NULL,
  mode TEXT NOT NULL DEFAULT 'pos_ticket_z',
  status TEXT NOT NULL DEFAULT 'PENDING',
  expected_cash NUMERIC(12,2) DEFAULT 0,
  actual_cash NUMERIC(12,2) DEFAULT 0,
  cheques_total NUMERIC(12,2) DEFAULT 0,
  credit_total NUMERIC(12,2) DEFAULT 0,
  expenses_total NUMERIC(12,2) DEFAULT 0,
  ecart_caisse NUMERIC(12,2) DEFAULT 0,
  ecart_stock_units INTEGER DEFAULT 0,
  payload JSONB DEFAULT '{}'::jsonb,
  audit_log JSONB DEFAULT '[]'::jsonb,
  override_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pos_cloud_clotures_seller_date
  ON public.pos_cloud_clotures (seller_code, date_cloture);

ALTER TABLE public.pos_cloud_clotures ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'pos_cloud_clotures'
      AND policyname = 'pos_cloud_clotures_all'
  ) THEN
    CREATE POLICY pos_cloud_clotures_all ON public.pos_cloud_clotures
      FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;
