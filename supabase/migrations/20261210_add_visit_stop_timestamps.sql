-- ============================================================
-- Migration: 20261210_add_visit_stop_timestamps
-- Purpose: Track driver arrival/departure at each point of sale
--          and compute the time spent on site (from barcode scan
--          / client selection to receipt print / sale validation).
-- ============================================================

-- 1. إضافة أعمدة زمن الوصول والمغادرة والمدة المستغرقة إلى جدول سجل الزيارات
ALTER TABLE public.client_visits
  ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS departed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;

-- 2. فهارس للمساعدة في استعلامات المسارات اليومية للسائق
CREATE INDEX IF NOT EXISTS idx_client_visits_arrived ON public.client_visits(arrived_at);
CREATE INDEX IF NOT EXISTS idx_client_visits_departed ON public.client_visits(departed_at);
CREATE INDEX IF NOT EXISTS idx_client_visits_client_day ON public.client_visits(client_id, arrived_at DESC);
