-- ============================================================
-- Migration: 20250906_add_outils_persistence
-- Purpose: Add persistence tables for Outils windows:
--          1. system_config (19 Divers Config parameters + Telegram)
--          2. document_counters (FactureCompteurs per year)
--          3. tarif_rules (16 fiche de tarifs Client & Type de Client views)
--          4. affectations (Clients/Vendeurs, Utilisateurs/Utilisateurs, Utilisateurs/Secteurs)
--          5. quick_creations (Caisses, Banques, Charges, Operations Banqaires, Remarques)
-- ============================================================

-- 1. System Config Table (Config / Paramétrage)
create table if not exists public.system_config (
  id uuid default gen_random_uuid() primary key,
  tab_name text default 'Divers' not null,
  label text unique not null,
  is_enabled boolean default false not null,
  text_value text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.system_config enable row level security;

create policy "Authenticated users can manage system_config" on public.system_config
  for all using (auth.role() = 'authenticated');

insert into public.system_config (tab_name, label, is_enabled)
values
  ('Divers', 'Plafond de crédit attribué à chaque agence', false),
  ('Divers', 'plafonner (0) les nouveaux clients', false),
  ('Divers', 'PMP: Calculer uniquement sur les BL facturés', false),
  ('Divers', 'POS Duplicata', false),
  ('Divers', 'Production PMP Variable', false),
  ('Divers', 'PU BL =>HT', false),
  ('Divers', 'reliquent en bon de livraison', false),
  ('Divers', 'Restriction GPS', false),
  ('Divers', 'séparation des Articles des Agences', false),
  ('Divers', 'séparation des Clients des Agences', false),
  ('Divers', 'séparation des Fournisseurs des Agences', false),
  ('Divers', 'Suggestion pour les PA par fournisseur', true),
  ('Divers', 'Ticket (BL) sans Remise', false),
  ('Divers', 'utiliser les modèles BL/Avoir', false),
  ('Divers', 'Utiliser Les papiers en-tête', false),
  ('Divers', 'Valeur TRF=>PMP', false),
  ('Divers', 'valorisé Les Transferts', true),
  ('Divers', 'Vente ignorer le prix minimum', false),
  ('Divers', 'Vente Choix Prix1/2/3', true)
on conflict (label) do nothing;

-- 2. Document Counters Table (FactureCompteurs)
create table if not exists public.document_counters (
  id uuid default gen_random_uuid() primary key,
  year integer unique not null,
  facture_counter integer default 1 not null,
  bl_counter integer default 9934 not null,
  devis_counter integer default 0 not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.document_counters enable row level security;

create policy "Authenticated users can manage document_counters" on public.document_counters
  for all using (auth.role() = 'authenticated');

insert into public.document_counters (year, facture_counter, bl_counter, devis_counter)
values
  (2026, 1, 9934, 0),
  (2025, 142, 18450, 12),
  (2024, 98, 15320, 8)
on conflict (year) do nothing;

-- 3. Tarif Rules Table (16 Fiche de Tarifs & Promotions views)
create table if not exists public.tarif_rules (
  id uuid default gen_random_uuid() primary key,
  view_mode text not null,
  target_key text not null,
  rows_json jsonb default '[]'::jsonb not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (view_mode, target_key)
);

alter table public.tarif_rules enable row level security;

create policy "Authenticated users can manage tarif_rules" on public.tarif_rules
  for all using (auth.role() = 'authenticated');

-- 4. Affectations Table (Clients/Vendeurs, Utilisateurs/Utilisateurs, Utilisateurs/Secteurs)
create table if not exists public.affectations (
  id uuid default gen_random_uuid() primary key,
  view_type text not null, -- 'clients' | 'utilisateurs' | 'secteurs'
  owner_code text not null,
  target_code text not null,
  is_affected boolean default true not null,
  extra jsonb default '{}'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (view_type, owner_code, target_code)
);

alter table public.affectations enable row level security;

create policy "Authenticated users can manage affectations" on public.affectations
  for all using (auth.role() = 'authenticated');

-- 5. Quick Creations Table (Caisses, Banques, Charges, Operations Banqaires, Remarques)
create table if not exists public.quick_creations (
  id uuid default gen_random_uuid() primary key,
  quick_type text not null, -- 'caisse' | 'banque' | 'charges' | 'agences' | 'ops_banque' | 'remarques'
  code text,
  nom text not null,
  is_active boolean default true not null,
  extra jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.quick_creations enable row level security;

create policy "Authenticated users can manage quick_creations" on public.quick_creations
  for all using (auth.role() = 'authenticated');

