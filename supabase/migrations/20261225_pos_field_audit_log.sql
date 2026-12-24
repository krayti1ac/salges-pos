CREATE TABLE IF NOT EXISTS public.pos_field_audit_log (
  id TEXT PRIMARY KEY,
  seller_code TEXT NOT NULL CHECK (char_length(btrim(seller_code)) > 0),
  seller_name TEXT,
  agency_code TEXT,
  action_type TEXT NOT NULL CHECK (
    action_type IN (
      'SALE_CREATED',
      'SALE_EDITED',
      'SALE_DELETED',
      'CART_CLEARED',
      'PAYMENT_RECORDED',
      'PAYMENT_EDITED',
      'CLIENT_CREATED',
      'CLIENT_EDITED',
      'PRICE_OVERRIDE',
      'DISCOUNT_APPLIED',
      'CREDIT_LIMIT_BLOCKED',
      'CLOTURE_SUBMITTED'
    )
  ),
  severity TEXT NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  entity_type TEXT CHECK (entity_type IN ('sale', 'payment', 'client', 'cart', 'cloture')),
  entity_id TEXT,
  amount NUMERIC(12,2),
  summary TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  is_offline BOOLEAN NOT NULL DEFAULT false,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.pos_field_audit_log DROP CONSTRAINT IF EXISTS pos_field_audit_log_action_type_check;
ALTER TABLE public.pos_field_audit_log ADD CONSTRAINT pos_field_audit_log_action_type_check
  CHECK (action_type IN (
    'SALE_CREATED',
    'SALE_EDITED',
    'SALE_DELETED',
    'CART_CLEARED',
    'PAYMENT_RECORDED',
    'PAYMENT_EDITED',
    'CLIENT_CREATED',
    'CLIENT_EDITED',
    'PRICE_OVERRIDE',
    'DISCOUNT_APPLIED',
    'CREDIT_LIMIT_BLOCKED',
    'CLOTURE_SUBMITTED'
  ));

ALTER TABLE public.pos_field_audit_log DROP CONSTRAINT IF EXISTS pos_field_audit_log_severity_check;
ALTER TABLE public.pos_field_audit_log ADD CONSTRAINT pos_field_audit_log_severity_check
  CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL'));

ALTER TABLE public.pos_field_audit_log DROP CONSTRAINT IF EXISTS pos_field_audit_log_entity_type_check;
ALTER TABLE public.pos_field_audit_log ADD CONSTRAINT pos_field_audit_log_entity_type_check
  CHECK (entity_type IS NULL OR entity_type IN ('sale', 'payment', 'client', 'cart', 'cloture'));

CREATE INDEX IF NOT EXISTS idx_pos_field_audit_log_seller_occurred_at
  ON public.pos_field_audit_log (seller_code, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_pos_field_audit_log_action_occurred_at
  ON public.pos_field_audit_log (action_type, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_pos_field_audit_log_agency_occurred_at
  ON public.pos_field_audit_log (agency_code, occurred_at DESC);

ALTER TABLE public.pos_field_audit_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.pos_field_audit_log TO anon, authenticated;

DROP POLICY IF EXISTS "Read pos_field_audit_log" ON public.pos_field_audit_log;
CREATE POLICY "Read pos_field_audit_log"
  ON public.pos_field_audit_log
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Insert pos_field_audit_log" ON public.pos_field_audit_log;
CREATE POLICY "Insert pos_field_audit_log"
  ON public.pos_field_audit_log
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (char_length(btrim(seller_code)) > 0);

DROP POLICY IF EXISTS "Update pos_field_audit_log" ON public.pos_field_audit_log;
CREATE POLICY "Update pos_field_audit_log"
  ON public.pos_field_audit_log
  FOR UPDATE
  TO anon, authenticated
  USING (char_length(btrim(seller_code)) > 0)
  WITH CHECK (char_length(btrim(seller_code)) > 0);