-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Profiles table (linked to auth.users)
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  agency_code text,
  agency_name text,
  full_name text
);

-- Clients table
create table if not exists public.clients (
  id uuid default gen_random_uuid() primary key,
  code text unique not null,
  name text not null,
  phone text,
  address text,
  sector text,
  ice text,
  email text,
  balance numeric default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Products table
create table if not exists public.products (
  id uuid default gen_random_uuid() primary key,
  code text unique not null,
  name text not null,
  unit_price numeric not null,
  stock numeric default 0,
  ref text
);

-- Sales table
create table if not exists public.sales (
  id uuid default gen_random_uuid() primary key,
  client_id uuid references public.clients(id) not null,
  seller_id uuid references auth.users(id) not null,
  sale_date timestamp with time zone default timezone('utc'::text, now()) not null,
  total numeric not null,
  payment_method text not null check (payment_method in ('cash','check','credit')),
  check_number text,
  is_validated boolean default false
);

-- Sale items table
create table if not exists public.sale_items (
  id uuid default gen_random_uuid() primary key,
  sale_id uuid references public.sales(id) on delete cascade not null,
  product_id uuid references public.products(id) not null,
  quantity numeric not null,
  unit_price numeric not null,
  discount numeric default 0,
  total numeric not null
);

-- Stock movements table
create table if not exists public.stock_movements (
  id uuid default gen_random_uuid() primary key,
  product_id uuid references public.products(id) not null,
  change numeric not null,
  reason text,
  reference_id uuid,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Payments table
create table if not exists public.payments (
  id uuid default gen_random_uuid() primary key,
  client_id uuid references public.clients(id) on delete cascade not null,
  amount numeric not null,
  date timestamp with time zone default timezone('utc'::text, now()) not null,
  description text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Financial movements table
create table if not exists public.financial_movements (
  id uuid default gen_random_uuid() primary key,
  type text not null,
  amount numeric not null,
  description text,
  reference_id uuid,
  reference_type text,
  date timestamp with time zone default timezone('utc'::text, now()) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- RLS Policies

alter table public.payments enable row level security;
alter table public.financial_movements enable row level security;

-- Payments: authenticated users can CRUD
create policy "Authenticated users can view payments" on public.payments
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert payments" on public.payments
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update payments" on public.payments
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete payments" on public.payments
  for delete using (auth.role() = 'authenticated');

-- Financial movements: authenticated users can CRUD
create policy "Authenticated users can view financial_movements" on public.financial_movements
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert financial_movements" on public.financial_movements
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update financial_movements" on public.financial_movements
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete financial_movements" on public.financial_movements
  for delete using (auth.role() = 'authenticated');

-- Profiles: users can view/update their own profile
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);

create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);

create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

-- Clients: authenticated users can CRUD
create policy "Authenticated users can view clients" on public.clients
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert clients" on public.clients
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update clients" on public.clients
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete clients" on public.clients
  for delete using (auth.role() = 'authenticated');

-- Products: authenticated users can CRUD
create policy "Authenticated users can view products" on public.products
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert products" on public.products
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update products" on public.products
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete products" on public.products
  for delete using (auth.role() = 'authenticated');

-- Sales: authenticated users can CRUD
create policy "Authenticated users can view sales" on public.sales
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert sales" on public.sales
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update sales" on public.sales
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete sales" on public.sales
  for delete using (auth.role() = 'authenticated');

-- Sale items: authenticated users can CRUD
create policy "Authenticated users can view sale_items" on public.sale_items
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert sale_items" on public.sale_items
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update sale_items" on public.sale_items
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete sale_items" on public.sale_items
  for delete using (auth.role() = 'authenticated');

-- Stock movements: authenticated users can CRUD
create policy "Authenticated users can view stock_movements" on public.stock_movements
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert stock_movements" on public.stock_movements
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update stock_movements" on public.stock_movements
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete stock_movements" on public.stock_movements
  for delete using (auth.role() = 'authenticated');