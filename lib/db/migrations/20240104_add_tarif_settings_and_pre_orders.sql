-- Migration: add_tarif_settings_and_pre_orders
-- Purpose: Adds tarif_settings table for max discount configuration
--          and ensures pre_orders table exists with proper schema

-- ============================================================
-- tarif_settings
-- ============================================================
create table if not exists public.tarif_settings (
  id uuid default gen_random_uuid() primary key,
  client_type text not null unique,
  max_discount numeric(5,2) not null default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Seed default values
insert into public.tarif_settings (client_type, max_discount)
values
  ('detail', 5),
  ('gros', 15),
  ('demi_gros', 10)
on conflict (client_type) do update set
  max_discount = excluded.max_discount,
  updated_at = timezone('utc'::text, now());

-- ============================================================
-- pre_orders
-- ============================================================
create table if not exists public.pre_orders (
  id uuid default gen_random_uuid() primary key,
  client_id uuid references public.clients(id) on delete cascade,
  client_name text not null,
  client_code text,
  seller_id uuid references public.profiles(id) on delete set null,
  truck_id uuid references public.profiles(id) on delete set null,
  items jsonb not null default '[]'::jsonb,
  total numeric(10,2) not null default 0,
  status text not null default 'PENDING' check (status in ('PENDING','VALIDATED','DELIVERED','CANCELLED')),
  notes text,
  preparation_reference text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_pre_orders_seller on public.pre_orders(seller_id);
create index if not exists idx_pre_orders_client on public.pre_orders(client_id);
create index if not exists idx_pre_orders_status on public.pre_orders(status);
create index if not exists idx_pre_orders_created on public.pre_orders(created_at desc);

alter table public.pre_orders enable row level security;

create policy "Authenticated users can view pre_orders" on public.pre_orders
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert pre_orders" on public.pre_orders
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update pre_orders" on public.pre_orders
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete pre_orders" on public.pre_orders
  for delete using (auth.role() = 'authenticated');

-- ============================================================
-- RLS for tarif_settings
-- ============================================================
alter table public.tarif_settings enable row level security;

create policy "Authenticated users can view tarif_settings" on public.tarif_settings
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert tarif_settings" on public.tarif_settings
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update tarif_settings" on public.tarif_settings
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete tarif_settings" on public.tarif_settings
  for delete using (auth.role() = 'authenticated');
