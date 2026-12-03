-- ==============================================================================
-- PHASE 5: Unified Operational Loop Tables (F15 -> POS -> H15/F45 -> F16 -> J+1)
-- Ensures full Supabase PostgreSQL schema parity alongside resilient shared JSON.
-- ==============================================================================

-- 1. T15 Commandes Tournées (Morning Truck Loading Bons)
create table if not exists public.t15_commandes_tournees (
  n_commande text primary key,
  date_commande text,
  code_tournee text,
  code_chauffeur text,
  vendeur_label text,
  code_vehicule text,
  typtrn text default 'N',
  valider boolean default false,
  afacturer boolean default true,
  mnt_art numeric default 0,
  mnt_art_pvn numeric default 0,
  header jsonb default '{}'::jsonb,
  lignes jsonb default '[]'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.t15_commandes_tournees enable row level security;
create policy "Authenticated users can select t15_commandes_tournees" on public.t15_commandes_tournees for select using (true);
create policy "Authenticated users can insert t15_commandes_tournees" on public.t15_commandes_tournees for insert with check (true);
create policy "Authenticated users can update t15_commandes_tournees" on public.t15_commandes_tournees for update using (true);
create policy "Authenticated users can delete t15_commandes_tournees" on public.t15_commandes_tournees for delete using (true);

-- 2. H15 / F45 Daily Stock Situations
create table if not exists public.h15_daily_stock_situations (
  date_iso text primary key,
  location text,
  veille_date_iso text,
  items jsonb default '[]'::jsonb,
  summary jsonb default '{}'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.h15_daily_stock_situations enable row level security;
create policy "Authenticated users can select h15_daily_stock_situations" on public.h15_daily_stock_situations for select using (true);
create policy "Authenticated users can insert h15_daily_stock_situations" on public.h15_daily_stock_situations for insert with check (true);
create policy "Authenticated users can update h15_daily_stock_situations" on public.h15_daily_stock_situations for update using (true);
create policy "Authenticated users can delete h15_daily_stock_situations" on public.h15_daily_stock_situations for delete using (true);

-- 3. F16 Clôtures Vendeurs (Guichet 60s & Comptoir 2030)
create table if not exists public.f16_clotures_vendeurs (
  id text primary key,
  seller_code text not null,
  seller_name text,
  date_cloture text,
  mode text default 'guichet_moderne',
  expected_cash numeric default 0,
  actual_cash numeric default 0,
  cheques_total numeric default 0,
  credit_total numeric default 0,
  expenses_total numeric default 0,
  ecart_caisse numeric default 0,
  ecart_stock_units integer default 0,
  payload jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.f16_clotures_vendeurs enable row level security;
create policy "Authenticated users can select f16_clotures_vendeurs" on public.f16_clotures_vendeurs for select using (true);
create policy "Authenticated users can insert f16_clotures_vendeurs" on public.f16_clotures_vendeurs for insert with check (true);
create policy "Authenticated users can update f16_clotures_vendeurs" on public.f16_clotures_vendeurs for update using (true);
create policy "Authenticated users can delete f16_clotures_vendeurs" on public.f16_clotures_vendeurs for delete using (true);

-- 4. R.Récup Healthy Evening Carryovers -> Next-Day Loading
create table if not exists public.rrecup_carryovers (
  seller_code text primary key,
  seller_name text,
  date_cloture text,
  numero_commande text,
  total_valeur_dh numeric default 0,
  articles jsonb default '[]'::jsonb,
  consumed_by_commande text,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.rrecup_carryovers enable row level security;
create policy "Authenticated users can select rrecup_carryovers" on public.rrecup_carryovers for select using (true);
create policy "Authenticated users can insert rrecup_carryovers" on public.rrecup_carryovers for insert with check (true);
create policy "Authenticated users can update rrecup_carryovers" on public.rrecup_carryovers for update using (true);
create policy "Authenticated users can delete rrecup_carryovers" on public.rrecup_carryovers for delete using (true);

-- 5. Mobile POS Field Operations (Expenses, Returns, Exchanges, Quittances)
create table if not exists public.pos_field_operations (
  id text primary key,
  op_type text not null,
  seller_code text,
  seller_id text,
  client_code text,
  amount numeric default 0,
  payload jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.pos_field_operations enable row level security;
create policy "Authenticated users can select pos_field_operations" on public.pos_field_operations for select using (true);
create policy "Authenticated users can insert pos_field_operations" on public.pos_field_operations for insert with check (true);
create policy "Authenticated users can update pos_field_operations" on public.pos_field_operations for update using (true);
create policy "Authenticated users can delete pos_field_operations" on public.pos_field_operations for delete using (true);
