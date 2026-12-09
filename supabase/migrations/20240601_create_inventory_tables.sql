-- ============================================================
-- Migration: create_inventory_tables
-- Purpose: Creates products and stock_movements tables for
--          inventory management, plus updates existing schema.
-- Run this in Supabase SQL Editor.
-- ============================================================

-- Products table
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  designation TEXT NOT NULL,
  pu DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  ref TEXT,
  discount DECIMAL(5,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Stock movements table
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  reason TEXT,
  reference_id UUID,
  reference_type TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_products_code ON public.products(code);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON public.stock_movements(product_id);

-- Enable RLS
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

-- Policies for products
CREATE POLICY "Allow public read access to products" ON public.products FOR SELECT USING (true);
CREATE POLICY "Allow public insert access to products" ON public.products FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update access to products" ON public.products FOR UPDATE USING (true);
CREATE POLICY "Allow public delete access to products" ON public.products FOR DELETE USING (true);

-- Policies for stock_movements
CREATE POLICY "Allow public read access to stock_movements" ON public.stock_movements FOR SELECT USING (true);
CREATE POLICY "Allow public insert access to stock_movements" ON public.stock_movements FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update access to stock_movements" ON public.stock_movements FOR UPDATE USING (true);
CREATE POLICY "Allow public delete access to stock_movements" ON public.stock_movements FOR DELETE USING (true);
