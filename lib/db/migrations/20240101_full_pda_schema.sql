-- ============================================================
-- Migration: 20240101_full_pda_schema
-- Purpose: Comprehensive PDA schema for Central Danone Depositaire Rif
-- Tables: agencies, profiles, sectors, clients, products,
--         truck_inventory, sales, sale_items, stock_movements,
--         product_exchanges, transfers, expenses
-- RPC: create_pda_sale (atomic sale creation)
-- ============================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ============================================================
-- 1. agencies
-- ============================================================
create table if not exists public.agencies (
  id uuid default gen_random_uuid() primary key,
  code text unique not null,
  name text not null,
  phone text,
  address text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- ============================================================
-- 2. profiles (linked to auth.users)
-- ============================================================
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  agency_id uuid references public.agencies(id) on delete set null,
  full_name text not null,
  seller_code text unique,
  phone text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.profiles add column if not exists agency_id uuid references public.agencies(id) on delete set null;
alter table public.profiles add column if not exists seller_code text unique;
alter table public.profiles add column if not exists phone text;

-- ============================================================
-- 3. sectors
-- ============================================================
create table if not exists public.sectors (
  id uuid default gen_random_uuid() primary key,
  agency_id uuid references public.agencies(id) on delete cascade not null,
  code text not null,
  name text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (agency_id, code)
);

-- ============================================================
-- 4. clients
-- ============================================================
create table if not exists public.clients (
  id uuid default gen_random_uuid() primary key,
  agency_id uuid references public.agencies(id) on delete cascade not null,
  sector_id uuid references public.sectors(id) on delete set null,
  code text unique not null,
  name text not null,
  phone text,
  ice text,
  address text,
  balance numeric default 0,
  notes text,
  prix_type text default 'detail' check (prix_type in ('detail','gros','demi_gros')),
  is_active boolean default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.clients add column if not exists agency_id uuid references public.agencies(id) on delete cascade;
alter table public.clients add column if not exists sector_id uuid references public.sectors(id) on delete set null;
alter table public.clients add column if not exists code text unique;
alter table public.clients add column if not exists ice text;
alter table public.clients add column if not exists notes text;
alter table public.clients add column if not exists prix_type text default 'detail';
alter table public.clients add column if not exists is_active boolean default true;
alter table public.clients add column if not exists updated_at timestamp with time zone default timezone('utc'::text, now()) not null;

-- ============================================================
-- 5. products
-- ============================================================
create table if not exists public.products (
  id uuid default gen_random_uuid() primary key,
  code text unique not null,
  designation text not null,
  ref text,
  pu numeric(10,2) not null,
  packaging_qty integer default 1,
  category text,
  image_url text,
  agency_id uuid references public.agencies(id) on delete cascade,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.products add column if not exists ref text;
alter table public.products add column if not exists packaging_qty integer default 1;
alter table public.products add column if not exists category text;
alter table public.products add column if not exists image_url text;
alter table public.products add column if not exists agency_id uuid references public.agencies(id) on delete cascade;
alter table public.products add column if not exists updated_at timestamp with time zone default timezone('utc'::text, now()) not null;

-- ============================================================
-- 6. truck_inventory
-- ============================================================
create table if not exists public.truck_inventory (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  product_id uuid references public.products(id) on delete cascade not null,
  stock integer default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (seller_id, product_id)
);

-- ============================================================
-- 7. sales
-- ============================================================
create table if not exists public.sales (
  id uuid default gen_random_uuid() primary key,
  invoice_number text unique not null,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  client_id uuid references public.clients(id) on delete cascade not null,
  total numeric(10,2) not null,
  discount numeric(10,2) default 0,
  reg_amount numeric(10,2) not null,
  payment_method text not null check (payment_method in ('ESPECE','CHEQ/EFF','CREDIT')),
  check_number text,
  due_date date,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.sales add column if not exists invoice_number text unique;
alter table public.sales add column if not exists seller_id uuid references public.profiles(id) on delete cascade;
alter table public.sales add column if not exists discount numeric(10,2) default 0;
alter table public.sales add column if not exists reg_amount numeric(10,2);
alter table public.sales add column if not exists check_number text;
alter table public.sales add column if not exists due_date date;

-- ============================================================
-- 8. sale_items
-- ============================================================
create table if not exists public.sale_items (
  id uuid default gen_random_uuid() primary key,
  sale_id uuid references public.sales(id) on delete cascade not null,
  product_id uuid references public.products(id) on delete cascade not null,
  quantity integer not null,
  unit_price numeric(10,2) not null,
  discount numeric(10,2) default 0,
  total numeric(10,2) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- ============================================================
-- 9. stock_movements
-- ============================================================
create table if not exists public.stock_movements (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  product_id uuid references public.products(id) on delete cascade not null,
  type text not null check (type in ('VENTE','RETOUR','TRANSFERT_IN','TRANSFERT_OUT','ECHANGE','AJUSTEMENT')),
  quantity integer not null,
  previous_stock integer not null,
  new_stock integer not null,
  reference_id uuid,
  notes text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.stock_movements add column if not exists seller_id uuid references public.profiles(id) on delete cascade;
alter table public.stock_movements add column if not exists previous_stock integer not null default 0;
alter table public.stock_movements add column if not exists new_stock integer not null default 0;
alter table public.stock_movements add column if not exists reference_id uuid;
alter table public.stock_movements add column if not exists notes text;

-- ============================================================
-- 10. product_exchanges
-- ============================================================
create table if not exists public.product_exchanges (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  client_id uuid references public.clients(id) on delete cascade not null,
  returned_product_id uuid references public.products(id) on delete cascade not null,
  returned_qty integer not null,
  replacement_product_id uuid references public.products(id) on delete cascade not null,
  replacement_qty integer not null,
  reason text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- ============================================================
-- 11. transfers
-- ============================================================
create table if not exists public.transfers (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  from_warehouse text not null,
  to_warehouse text not null,
  product_id uuid references public.products(id) on delete cascade not null,
  quantity integer not null,
  notes text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- ============================================================
-- 12. expenses
-- ============================================================
create table if not exists public.expenses (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  category text not null,
  amount numeric(10,2) not null,
  date date not null default timezone('utc'::text, now())::date,
  description text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- ============================================================
-- SEQUENCES
-- ============================================================
create sequence if not exists public.invoice_number_seq
  start with 1000000
  increment by 1
  minvalue 1000000
  owned by nothing;

-- ============================================================
-- INDEXES
-- ============================================================
create index if not exists idx_clients_agency on public.clients(agency_id);
create index if not exists idx_clients_sector on public.clients(sector_id);
create index if not exists idx_products_agency on public.products(agency_id);
create index if not exists idx_sales_seller on public.sales(seller_id);
create index if not exists idx_sales_client on public.sales(client_id);
create index if not exists idx_sales_created on public.sales(created_at desc);
create index if not exists idx_sale_items_sale on public.sale_items(sale_id);
create index if not exists idx_stock_movements_seller on public.stock_movements(seller_id);
create index if not exists idx_stock_movements_product on public.stock_movements(product_id);
create index if not exists idx_truck_inventory_seller on public.truck_inventory(seller_id);
create index if not exists idx_transfers_seller on public.transfers(seller_id);
create index if not exists idx_expenses_seller on public.expenses(seller_id);
create index if not exists idx_exchanges_seller on public.product_exchanges(seller_id);

-- ============================================================
-- RPC: create_pda_sale
-- Atomic creation of a sale with truck inventory deduction,
-- stock movement logging, invoice numbering, and client balance update.
-- ============================================================
create or replace function public.create_pda_sale(
  p_seller_id    uuid,
  p_client_id    uuid,
  p_payment_method text,
  p_reg_amount   numeric,
  p_items        jsonb,   -- array of {productId, quantity}
  p_discount     numeric default 0,
  p_check_number text default null,
  p_due_date     date default null
)
returns jsonb
language plpgsql
as $$
declare
  v_sale_id        uuid;
  v_invoice_number text;
  v_total          numeric := 0;
  v_item           jsonb;
  v_product        record;
  v_truck_stock    integer;
  v_previous_stock integer;
  v_new_stock      integer;
  v_quantity       integer;
  v_product_id     uuid;
  v_unit_price     numeric;
  v_item_discount  numeric;
  v_item_total     numeric;
begin
  -- Lock all involved truck inventory rows to prevent race conditions
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'productId')::uuid;
    v_quantity   := (v_item->>'quantity')::integer;

    select stock into v_truck_stock
    from public.truck_inventory
    where seller_id = p_seller_id
      and product_id = v_product_id
    for update;

    if not found then
      raise exception 'المنتج % غير موجود في مخزون الشاحنة', v_product_id;
    end if;

    if v_truck_stock < v_quantity then
      raise exception 'الكمية المطلوبة من المنتج % تتجاوز مخزون الشاحنة (% متاح, % مطلوب)',
        v_product_id, v_truck_stock, v_quantity;
    end if;
  end loop;

  -- Calculate total
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'productId')::uuid;
    v_quantity   := (v_item->>'quantity')::integer;

    select pu into v_product
    from public.products
    where id = v_product_id;

    if not found then
      raise exception 'المنتج % غير موجود', v_product_id;
    end if;

    v_unit_price := coalesce((v_item->>'unitPrice')::numeric, v_product.pu);
    v_item_discount := coalesce((v_item->>'discount')::numeric, 0);
    v_item_total := coalesce((v_item->>'totalLine')::numeric, (v_unit_price * v_quantity) - v_item_discount);

    v_total := v_total + v_item_total;
  end loop;

  -- Apply discount
  v_total := v_total - p_discount;

  -- Generate invoice number from sequence
  v_invoice_number := 'BL-' || nextval('public.invoice_number_seq');

  -- Insert sale
  insert into public.sales (
    invoice_number,
    seller_id,
    client_id,
    total,
    discount,
    reg_amount,
    payment_method,
    check_number,
    due_date
  ) values (
    v_invoice_number,
    p_seller_id,
    p_client_id,
    v_total,
    p_discount,
    p_reg_amount,
    p_payment_method,
    p_check_number,
    p_due_date
  )
  returning id into v_sale_id;

  -- Insert sale items and update truck inventory
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'productId')::uuid;
    v_quantity   := (v_item->>'quantity')::integer;

    -- Get current unit price
    select pu, packaging_qty into v_product
    from public.products
    where id = v_product_id;

    v_unit_price := coalesce((v_item->>'unitPrice')::numeric, v_product.pu);
    v_item_discount := coalesce((v_item->>'discount')::numeric, 0);
    v_item_total := coalesce((v_item->>'totalLine')::numeric, (v_unit_price * v_quantity) - v_item_discount);

    -- Insert sale item
    insert into public.sale_items (
      sale_id,
      product_id,
      quantity,
      unit_price,
      discount,
      total
    ) values (
      v_sale_id,
      v_product_id,
      v_quantity,
      v_unit_price,
      v_item_discount,
      v_item_total
    );

    -- Update truck inventory
    select stock into v_truck_stock
    from public.truck_inventory
    where seller_id = p_seller_id
      and product_id = v_product_id
    for update;

    v_previous_stock := v_truck_stock;
    v_new_stock := v_previous_stock - v_quantity;

    update public.truck_inventory
    set stock = v_new_stock,
        updated_at = timezone('utc'::text, now())
    where seller_id = p_seller_id
      and product_id = v_product_id;

    -- Log stock movement
    insert into public.stock_movements (
      seller_id,
      product_id,
      type,
      quantity,
      previous_stock,
      new_stock,
      reference_id,
      notes
    ) values (
      p_seller_id,
      v_product_id,
      'VENTE',
      -v_quantity,
      v_previous_stock,
      v_new_stock,
      v_sale_id,
      'فاتورة ' || v_invoice_number
    );
  end loop;

  -- Update client balance if credit or partial payment
  if p_payment_method = 'CREDIT' or v_total > p_reg_amount then
    update public.clients
    set balance = balance + (v_total - p_reg_amount),
        updated_at = timezone('utc'::text, now())
    where id = p_client_id;
  end if;

  -- Return comprehensive invoice object
  return jsonb_build_object(
    'id',              v_sale_id,
    'invoice_number',  v_invoice_number,
    'header',          'Central Danone *Depositaire Rif *',
    'seller_id',       p_seller_id,
    'client_id',       p_client_id,
    'total',           v_total,
    'discount',        p_discount,
    'reg_amount',      p_reg_amount,
    'balance_due',     v_total - p_reg_amount,
    'payment_method',  p_payment_method,
    'check_number',    p_check_number,
    'due_date',        p_due_date,
    'created_at',      timezone('utc'::text, now()),
    'items',           (
      select jsonb_agg(
        jsonb_build_object(
          'product_id',  ti.product_id,
          'quantity',    ti.quantity,
          'unit_price',  ti.unit_price,
          'discount',    ti.discount,
          'total',       ti.total
        )
      )
      from public.sale_items ti
      where ti.sale_id = v_sale_id
    )
  );
end;
$$;

grant execute on function public.create_pda_sale(
  uuid, uuid, text, numeric, jsonb, numeric, text, date
) to authenticated, anon;

-- ============================================================
-- RLS POLICIES
-- ============================================================

alter table public.agencies enable row level security;
alter table public.profiles enable row level security;
alter table public.sectors enable row level security;
alter table public.clients enable row level security;
alter table public.products enable row level security;
alter table public.truck_inventory enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.product_exchanges enable row level security;
alter table public.transfers enable row level security;
alter table public.expenses enable row level security;

-- agencies
create policy "Authenticated users can view agencies" on public.agencies
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert agencies" on public.agencies
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update agencies" on public.agencies
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete agencies" on public.agencies
  for delete using (auth.role() = 'authenticated');

-- profiles
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);

create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);

create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

-- sectors
create policy "Authenticated users can view sectors" on public.sectors
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert sectors" on public.sectors
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update sectors" on public.sectors
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete sectors" on public.sectors
  for delete using (auth.role() = 'authenticated');

-- clients
create policy "Authenticated users can view clients" on public.clients
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert clients" on public.clients
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update clients" on public.clients
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete clients" on public.clients
  for delete using (auth.role() = 'authenticated');

-- products
create policy "Authenticated users can view products" on public.products
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert products" on public.products
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update products" on public.products
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete products" on public.products
  for delete using (auth.role() = 'authenticated');

-- truck_inventory
create policy "Authenticated users can view truck_inventory" on public.truck_inventory
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert truck_inventory" on public.truck_inventory
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update truck_inventory" on public.truck_inventory
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete truck_inventory" on public.truck_inventory
  for delete using (auth.role() = 'authenticated');

-- sales
create policy "Authenticated users can view sales" on public.sales
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert sales" on public.sales
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update sales" on public.sales
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete sales" on public.sales
  for delete using (auth.role() = 'authenticated');

-- sale_items
create policy "Authenticated users can view sale_items" on public.sale_items
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert sale_items" on public.sale_items
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update sale_items" on public.sale_items
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete sale_items" on public.sale_items
  for delete using (auth.role() = 'authenticated');

-- stock_movements
create policy "Authenticated users can view stock_movements" on public.stock_movements
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert stock_movements" on public.stock_movements
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update stock_movements" on public.stock_movements
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete stock_movements" on public.stock_movements
  for delete using (auth.role() = 'authenticated');

-- product_exchanges
create policy "Authenticated users can view product_exchanges" on public.product_exchanges
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert product_exchanges" on public.product_exchanges
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update product_exchanges" on public.product_exchanges
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete product_exchanges" on public.product_exchanges
  for delete using (auth.role() = 'authenticated');

-- transfers
create policy "Authenticated users can view transfers" on public.transfers
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert transfers" on public.transfers
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update transfers" on public.transfers
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete transfers" on public.transfers
  for delete using (auth.role() = 'authenticated');

-- expenses
create policy "Authenticated users can view expenses" on public.expenses
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert expenses" on public.expenses
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update expenses" on public.expenses
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete expenses" on public.expenses
  for delete using (auth.role() = 'authenticated');
