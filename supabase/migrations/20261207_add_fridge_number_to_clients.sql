alter table public.clients add column if not exists fridge_number text;
comment on column public.clients.fridge_number is 'Fridge number (alphanumeric)';

