-- ============================================================
-- Migration: 20250904_create_sellers_table
-- Purpose: Seller authentication table with password support
-- ============================================================

create table if not exists public.sellers (
  id uuid default gen_random_uuid() primary key,
  agency_id uuid references public.agencies(id) on delete cascade not null,
  seller_code text unique not null,
  full_name text not null,
  phone text,
  password_hash text,
  is_active boolean default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_sellers_code on public.sellers(seller_code);
create index if not exists idx_sellers_agency on public.sellers(agency_id);

alter table public.sellers enable row level security;

create policy "Authenticated users can view sellers" on public.sellers
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert sellers" on public.sellers
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update sellers" on public.sellers
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete sellers" on public.sellers
  for delete using (auth.role() = 'authenticated');
