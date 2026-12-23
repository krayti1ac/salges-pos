-- Add user_agencies table to map users to multiple agencies
-- This table supports many-to-many relationship between users and agencies

create table if not exists public.user_agencies (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  agency_id uuid references public.agencies on delete cascade not null,
  can_edit boolean default false,
  can_view boolean default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (user_id, agency_id)
);

-- Enable RLS
alter table public.user_agencies enable row level security;

-- Policy: authenticated users can view only their own agency assignments
create policy "Users can view own user_agencies" on public.user_agencies
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Policy: service_role manages user_agencies (avoid deprecated auth.role())
create policy "Service role manages user_agencies" on public.user_agencies
  for all
  to service_role
  using (true)
  with check (true);

-- Indexes for performance
create index if not exists idx_user_agencies_user on public.user_agencies(user_id);
create index if not exists idx_user_agencies_agency on public.user_agencies(agency_id);
