-- SALGES Fleet — Vehicle Documents & Preventive Maintenance Expiry Tracking
-- Safe additive migration, identical across salges-desktop and salges-pos.

ALTER TABLE public.fleet_vehicles
  ADD COLUMN IF NOT EXISTS assurance_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS visite_technique_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS vignette_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS agrement_frigo_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS vidange_next_date DATE,
  ADD COLUMN IF NOT EXISTS documents_notes TEXT;
