-- Add historical cost price to sale_items so profit reports remain accurate
-- even when product pmp (purchase price) changes later.
-- Also add due_date to purchases for supplier payment tracking.

alter table public.sale_items
  add column if not exists cost_price numeric default 0;

comment on column public.sale_items.cost_price is 'Product purchase price (pmp) locked at sale time for historical profit calculation';

-- Ensure purchases table has due_date for supplier payment tracking
alter table public.purchases
  add column if not exists due_date date;

create index if not exists idx_purchases_due_date on public.purchases (due_date) where due_date is not null;
create index if not exists idx_sales_sale_date on public.sales (sale_date);

comment on column public.purchases.due_date is 'Supplier invoice payment due date';

-- Security-invoker view: daily net profit per sale item (sale price - locked cost price) x qty - discount
create or replace view public.v_daily_net_profit
with (security_invoker = true) as
select
  s.id as sale_id,
  s.invoice_number,
  s.sale_date::date as sale_date,
  s.seller_code,
  s.client_code,
  s.payment_method,
  si.product_id,
  p.code as product_code,
  p.designation as product_designation,
  si.quantity,
  si.unit_price as sale_price,
  si.cost_price as cost_price_at_sale,
  si.discount as line_discount,
  si.total as line_total_sale,
  (si.quantity * si.cost_price) as line_cost_total,
  round(((si.unit_price - si.cost_price) * si.quantity)::numeric, 2) as line_gross_profit,
  round((((si.unit_price - si.cost_price) * si.quantity) - si.discount)::numeric, 2) as line_net_profit
from public.sales s
join public.sale_items si on si.sale_id = s.id
left join public.products p on p.id = si.product_id
where s.status = 'validated'
  and s.sale_date is not null;

grant select on public.v_daily_net_profit to anon, authenticated;
