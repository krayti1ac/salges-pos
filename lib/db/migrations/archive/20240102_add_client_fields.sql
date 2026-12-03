-- Migration: add_client_fields
-- Purpose: Adds missing columns to the clients table
-- Run this in Supabase SQL Editor (or via supabase db push)

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS type TEXT,
  ADD COLUMN IF NOT EXISTS prix_type TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS qr_code TEXT;

CREATE INDEX IF NOT EXISTS idx_clients_type ON public.clients(type);
CREATE INDEX IF NOT EXISTS idx_clients_email ON public.clients(email);
