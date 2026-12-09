-- =============================================================================
-- Migration 010: SALGES Role-Based Smart Workspaces, Unified 60s Settlement Desk,
-- Evening Truck Auto-Reconciliation, and Telegram Smart Alerts
-- =============================================================================

-- 1. Table: seller_clotures (Guichet Clôture Vendeur 60s & Réconciliation Quai)
CREATE TABLE IF NOT EXISTS public.seller_clotures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cloture_date DATE NOT NULL DEFAULT CURRENT_DATE,
  seller_code TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  secteur TEXT,
  matricule TEXT,
  ca_espece_attendu NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ca_espece_compte NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ca_cheque NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ca_credit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_charges_route NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ecart_caisse NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ecart_stock_unites INTEGER NOT NULL DEFAULT 0,
  ecart_stock_valeur NUMERIC(12, 2) NOT NULL DEFAULT 0,
  stock_change_unites INTEGER NOT NULL DEFAULT 0,
  billets_json JSONB DEFAULT '{}'::jsonb,
  qr_payload TEXT,
  bon_decharge_num TEXT,
  status TEXT NOT NULL DEFAULT 'VALIDATED',
  validated_by TEXT DEFAULT 'Comptable',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Table: telegram_smart_alerts (Chaine Telegram Live Audit Log)
CREATE TABLE IF NOT EXISTS public.telegram_smart_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_code TEXT NOT NULL,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('SUPP_TICKET', 'REMISE_EXCEPTIONNELLE', 'CHEQUE_IMPAYE', 'ECART_STOCK', 'CLOTURE_VENDEUR')),
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('critical', 'warning', 'info')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  agency TEXT NOT NULL,
  operator_name TEXT NOT NULL,
  sent_to_telegram BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Table: client_visit_logs (SALGES Mobile GPS Route & Motifs de Non-Achat)
CREATE TABLE IF NOT EXISTS public.client_visit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  seller_code TEXT NOT NULL,
  client_code TEXT NOT NULL,
  client_name TEXT NOT NULL,
  secteur TEXT,
  distance_meters INTEGER DEFAULT 0,
  visit_status TEXT NOT NULL DEFAULT 'pending' CHECK (visit_status IN ('pending', 'sold', 'refused')),
  refusal_reason_ar TEXT,
  supervisor_action TEXT,
  gps_lat DOUBLE PRECISION,
  gps_lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seller_clotures_date ON public.seller_clotures(cloture_date, seller_code);
CREATE INDEX IF NOT EXISTS idx_telegram_alerts_created ON public.telegram_smart_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_visit_logs_date ON public.client_visit_logs(visit_date, seller_code);

