-- Undo for supabase/migrations/20261222130000_portal_hardening_part2.sql
-- Recreates every policy part 2 dropped exactly as it was live (from esr_private.policy_backup),
-- and removes the admin-only policies part 2 added. No data changes.

begin;

drop policy if exists menu_items_workspace_read on public.menu_items;
drop policy if exists menu_items_admin_write on public.menu_items;
drop policy if exists restaurant_images_admin_write on public.restaurant_images;
drop policy if exists review_responses_admin_write on public.review_responses;
drop policy if exists esr_restaurant_images_admin_insert on storage.objects;
drop policy if exists esr_restaurant_images_admin_update on storage.objects;
drop policy if exists esr_restaurant_images_admin_delete on storage.objects;

do $$
declare
  p record;
  role_list text;
begin
  for p in select * from esr_private.policy_backup where migration = 'part2' order by id loop
    select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ')
      into role_list from unnest(p.roles) as r;
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    execute format('create policy %I on %I.%I as %s for %s to %s%s%s',
      p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, role_list,
      case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
      case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end);
  end loop;
end $$;

delete from esr_private.policy_backup where migration = 'part2';

commit;
