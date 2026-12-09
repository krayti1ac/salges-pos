-- ============================================================
-- Migration: 20250904_create_agencies_table
-- Purpose: Create the agencies table that was missing from
--          the initial database schema and is required for
--          login and seller management.
-- ============================================================

create table if not exists public.agencies (
  id uuid default gen_random_uuid() primary key,
  code text unique not null,
  name text not null,
  phone text,
  address text,
  header1 text,
  header2 text,
  footer1 text,
  footer2 text,
  quartier text,
  logo_url text,
  cachet_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_agencies_code on public.agencies(code);

alter table public.agencies enable row level security;

create policy "Anyone can view agencies" on public.agencies
  for select using (true);

create policy "Authenticated users can insert agencies" on public.agencies
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update agencies" on public.agencies
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete agencies" on public.agencies
  for delete using (auth.role() = 'authenticated');
