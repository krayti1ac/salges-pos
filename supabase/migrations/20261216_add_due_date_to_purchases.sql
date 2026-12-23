-- Add due_date to purchases table for supplier payment due date tracking

alter table public.purchases
  add column if not exists due_date date;

create index if not exists idx_purchases_due_date on public.purchases (due_date) where due_date is not null;

comment on column public.purchases.due_date is 'Supplier invoice payment due date';
