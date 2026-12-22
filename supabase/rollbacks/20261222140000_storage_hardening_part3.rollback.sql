-- Undo for supabase/migrations/20261222140000_storage_hardening_part3.sql
-- Recreates every policy part 3 dropped exactly as it was live and removes the ones it added.

begin;

drop policy if exists esr_ads_admin_insert on storage.objects;
drop policy if exists esr_ads_admin_update on storage.objects;
drop policy if exists esr_ads_admin_delete on storage.objects;
drop policy if exists esr_review_images_own_insert on storage.objects;
drop policy if exists esr_review_images_own_update on storage.objects;
drop policy if exists esr_review_images_own_delete on storage.objects;
drop policy if exists esr_feed_stories_own_insert on storage.objects;
drop policy if exists esr_feed_stories_own_update on storage.objects;
drop policy if exists esr_feed_stories_own_delete on storage.objects;

do $$
declare
  p record;
  role_list text;
begin
  for p in select * from esr_private.policy_backup where migration = 'part3' order by id loop
    select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ')
      into role_list from unnest(p.roles) as r;
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    execute format('create policy %I on %I.%I as %s for %s to %s%s%s',
      p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, role_list,
      case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
      case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end);
  end loop;
end $$;

delete from esr_private.policy_backup where migration = 'part3';

commit;
