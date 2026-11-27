-- ============================================================
-- Migration: 20250903_create_expenses_table
-- Purpose: Create the expenses table that was missing from
--          the initial database schema.
-- ============================================================

create table if not exists public.expenses (
  id uuid default gen_random_uuid() primary key,
  seller_id uuid references public.profiles(id) on delete cascade not null,
  category text not null,
  amount numeric(10,2) not null,
  date date not null default timezone('utc'::text, now())::date,
  description text,
  approved boolean,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_expenses_seller on public.expenses(seller_id);
create index if not exists idx_expenses_date on public.expenses(date);

alter table public.expenses enable row level security;

create policy "Authenticated users can view expenses" on public.expenses
  for select using (auth.role() = 'authenticated');

create policy "Authenticated users can insert expenses" on public.expenses
  for insert with check (auth.role() = 'authenticated');

create policy "Authenticated users can update expenses" on public.expenses
  for update using (auth.role() = 'authenticated');

create policy "Authenticated users can delete expenses" on public.expenses
  for delete using (auth.role() = 'authenticated');
