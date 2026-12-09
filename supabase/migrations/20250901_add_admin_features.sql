-- ============================================================
-- Migration: 20250901_add_admin_features
-- Purpose: Add admin features for user permissions,
--          agency settings, and monthly objectives.
-- ============================================================

-- 1. Extend agencies table with settings fields
alter table public.agencies add column if not exists header1 text;
alter table public.agencies add column if not exists header2 text;
alter table public.agencies add column if not exists footer1 text;
alter table public.agencies add column if not exists footer2 text;
alter table public.agencies add column if not exists quartier text;
alter table public.agencies add column if not exists logo_url text;
alter table public.agencies add column if not exists cachet_url text;

-- 2. PDA permissions table
create table if not exists public.pda_permissions (
  id uuid default gen_random_uuid() primary key,
  profile_id uuid references public.profiles(id) on delete cascade not null,
  permission_key text not null,
  is_allowed boolean default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (profile_id, permission_key)
);

alter table public.pda_permissions enable row level security;

create policy "Authenticated users can view pda_permissions" on public.pda_permissions
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert pda_permissions" on public.pda_permissions
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update pda_permissions" on public.pda_permissions
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete pda_permissions" on public.pda_permissions
  for delete using (auth.role() = 'authenticated');

-- 3. Objectives table
create table if not exists public.objectives (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  month integer not null check (month >= 1 and month <= 12),
  year integer not null,
  amount numeric default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (seller_id, month, year)
);

alter table public.objectives enable row level security;

create policy "Authenticated users can manage objectives" on public.objectives
  for all using (auth.role() = 'authenticated');

create index if not exists idx_objectives_seller on public.objectives(seller_id);

-- Seed default agency settings for Central Danone (code 105)
update public.agencies
set
  header1 = 'Central Danone *Depositaire Rif *',
  header2 = 'Quartier olad mimoun rue 8 n24 nador',
  footer1 = 'Tel : 0536 60 00 45',
  footer2 = '0668 80 64 00',
  quartier = 'Quartier olad mimoun rue 8 n24 nador'
where code = '105';
