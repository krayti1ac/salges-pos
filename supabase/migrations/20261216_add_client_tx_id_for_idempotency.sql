-- Add client_tx_id column to sales and stock_movements for idempotency
-- Ensures no duplicate sale processing or stock deduction when syncing offline queue after network interruptions

alter table public.sales
  add column if not exists client_tx_id text;

create unique index if not exists idx_sales_client_tx_id
  on public.sales (client_tx_id)
  where client_tx_id is not null;

alter table public.stock_movements
  add column if not exists client_tx_id text;

create index if not exists idx_stock_movements_client_tx_id
  on public.stock_movements (client_tx_id)
  where client_tx_id is not null;

-- Comment for documentation
comment on column public.sales.client_tx_id is 'Unique client transaction id for idempotent sale processing (offline sync dedup)';
comment on column public.stock_movements.client_tx_id is 'Links stock movement to the originating client_tx_id for traceability';
