-- Migration: create_profile_on_signup
-- Purpose: Automatically creates a profile row when a new user signs up.

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, agency_code, agency_name, full_name)
  values (new.id, '', '', '')
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
