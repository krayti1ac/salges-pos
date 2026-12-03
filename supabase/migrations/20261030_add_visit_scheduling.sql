-- ============================================================
-- Migration: 20261030_add_visit_scheduling
-- Purpose: Adds visit frequency, visit days, seller rest day,
--          and automatic visit tracking for SALGES (Desktop + Mobile)
-- ============================================================

-- 1. إضافة يوم الراحة للبائع في جدول profiles (0 = الأحد افتراضياً)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS rest_day INTEGER DEFAULT 0 CHECK (rest_day BETWEEN 0 AND 6);

-- 2. إضافة نمط وأيام الزيارة للقطاعات (sectors) لتوريثها للزبائن تلقائياً
ALTER TABLE public.sectors
  ADD COLUMN IF NOT EXISTS visit_frequency TEXT DEFAULT 'THREE_DAYS_MWF',
  ADD COLUMN IF NOT EXISTS visit_days INTEGER[] DEFAULT ARRAY[1, 3, 5];

-- 3. إضافة إعدادات الزيارة وتاريخ آخر زيارة لجدول الزبائن (clients)
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS visit_frequency TEXT DEFAULT 'THREE_DAYS_MWF',
  ADD COLUMN IF NOT EXISTS visit_days INTEGER[] DEFAULT ARRAY[1, 3, 5],
  ADD COLUMN IF NOT EXISTS last_visit_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_visit_outcome TEXT DEFAULT 'SALE'; -- 'SALE' | 'NO_SALE'

-- 4. إنشاء جدول سجل الزيارات الميدانية (client_visits)
CREATE TABLE IF NOT EXISTS public.client_visits (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  seller_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  agency_id UUID REFERENCES public.agencies(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (outcome IN ('SALE', 'NO_SALE')),
  reason_ar TEXT, -- سبب عدم البيع بالعربية (مثل: المحل مغلق، لديه مخزون، ثلاجة معطلة)
  sale_id UUID REFERENCES public.sales(id) ON DELETE SET NULL,
  gps_lat NUMERIC(10, 7),
  gps_lng NUMERIC(10, 7),
  visited_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_client_visits_client ON public.client_visits(client_id, visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_visits_seller ON public.client_visits(seller_id, visited_at DESC);

ALTER TABLE public.client_visits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage client_visits" ON public.client_visits
  FOR ALL USING (auth.role() = 'authenticated');

-- 5. Trigger لتحديث last_visit_at تلقائياً في جدول clients فور إنشاء أي فاتورة بيع (sales)
CREATE OR REPLACE FUNCTION public.trg_mark_client_visited_on_sale()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.clients
  SET last_visit_at = NEW.created_at,
      last_visit_outcome = 'SALE',
      updated_at = timezone('utc'::text, now())
  WHERE id = NEW.client_id;

  INSERT INTO public.client_visits (client_id, seller_id, outcome, sale_id, visited_at)
  VALUES (NEW.client_id, NEW.seller_id, 'SALE', NEW.id, NEW.created_at);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS after_sale_mark_visit ON public.sales;
CREATE TRIGGER after_sale_mark_visit
  AFTER INSERT ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_mark_client_visited_on_sale();

