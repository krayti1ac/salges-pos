-- ============================================================
-- Migration: 20250902_add_seller_commissions
-- Purpose: Add seller product commissions table for UsersCommissions screen.
-- ============================================================

create table if not exists public.seller_commissions (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  product_id uuid references public.products(id) on delete cascade not null,
  gain numeric default 0,
  gain_percent numeric default 0,
  erreur text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (seller_id, product_id)
);

alter table public.seller_commissions enable row level security;

create policy "Authenticated users can view seller_commissions" on public.seller_commissions
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert seller_commissions" on public.seller_commissions
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update seller_commissions" on public.seller_commissions
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete seller_commissions" on public.seller_commissions
  for delete using (auth.role() = 'authenticated');

create index if not exists idx_seller_commissions_seller on public.seller_commissions(seller_id);
create index if not exists idx_seller_commissions_product on public.seller_commissions(product_id);
