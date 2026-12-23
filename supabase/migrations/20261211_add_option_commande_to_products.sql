-- Add option commande flag to products
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS option_commande BOOLEAN DEFAULT FALSE;