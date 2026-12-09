update public.profiles
set role = 'customer'
where role = 'admin';

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'diner', 'owner', 'restaurant'));

create or replace function public.protect_profile_workspace_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() = old.id
    and (new.role is distinct from old.role
      or new.restaurant_id is distinct from old.restaurant_id
      or new.status is distinct from old.status) then
    raise exception 'Profile role, restaurant assignment, and status cannot be changed by the account owner';
  end if;
  return new;
end;
$$;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname in ('public', 'storage')
      and (
        coalesce(qual, '') ilike '%is_admin%'
        or coalesce(with_check, '') ilike '%is_admin%'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end $$;

drop function if exists public.is_admin();
drop table if exists public.admin_ads;
drop table if exists public.application_versions;
