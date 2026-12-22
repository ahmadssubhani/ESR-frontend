-- ESR restaurant portal hardening, part 2 of 3.
--
-- Run AFTER the new main-site code is deployed (it sends menu, image, review-reply and file uploads
-- through server routes that use the service-role key). Do not run it while the old portal is live:
-- the old portal writes menu items and restaurant images straight from the browser.
-- Requires part 1 (uses esr_private.policy_backup).
-- Undo: supabase/rollbacks/20261222130000_portal_hardening_part2.rollback.sql

begin;

-- ---------------------------------------------------------------------------------------------
-- 1. Capture, then drop, the owner write policies on menu items, image records and review replies.
-- ---------------------------------------------------------------------------------------------
insert into esr_private.policy_backup (migration, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check)
select 'part2', schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname, tablename, policyname) in (
  ('public', 'menu_items', 'menu_items_restaurant_write'),
  ('public', 'restaurant_images', 'restaurant_images_restaurant_write'),
  ('public', 'review_responses', 'review_responses_restaurant_write')
)
on conflict (migration, schemaname, tablename, policyname) do nothing;

drop policy if exists menu_items_restaurant_write on public.menu_items;
drop policy if exists restaurant_images_restaurant_write on public.restaurant_images;
drop policy if exists review_responses_restaurant_write on public.review_responses;

-- Owners still read their own dishes, including unavailable ones. Admins keep full access.
drop policy if exists menu_items_workspace_read on public.menu_items;
create policy menu_items_workspace_read on public.menu_items for select
  using (public.is_restaurant_for(restaurant_id));
drop policy if exists menu_items_admin_write on public.menu_items;
create policy menu_items_admin_write on public.menu_items for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists restaurant_images_admin_write on public.restaurant_images;
create policy restaurant_images_admin_write on public.restaurant_images for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists review_responses_admin_write on public.review_responses;
create policy review_responses_admin_write on public.review_responses for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------------------------
-- 2. Files in restaurant-images: remove EVERY write policy on that bucket, whatever its name:
--    the open "ESR auth upload/update/delete ..." ones (any signed-in user), the
--    "restaurant-images owner ..." ones (folder named by user id) and the workspace ones.
--    Uploads and deletes then happen only through the server (service role) or by admins.
--    Public read is untouched.
-- ---------------------------------------------------------------------------------------------
do $$
declare
  p record;
  expr text;
begin
  for p in
    select * from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) like '%''restaurant-images''%'
      and policyname not like 'esr\_restaurant\_images\_admin\_%'
  loop
    expr := coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '');
    -- Never silently drop a policy that also covers other buckets: stop and review instead.
    if expr ~ '''(ads|review-images|feed-stories|avatars)''' then
      raise exception 'Policy "%" covers restaurant-images and another bucket. Review it by hand.', p.policyname;
    end if;
    insert into esr_private.policy_backup (migration, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check)
    values ('part2', p.schemaname, p.tablename, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check)
    on conflict (migration, schemaname, tablename, policyname) do nothing;
    execute format('drop policy %I on storage.objects', p.policyname);
    raise notice 'Dropped storage policy "%" (%).', p.policyname, p.cmd;
  end loop;
end $$;

drop policy if exists esr_restaurant_images_admin_insert on storage.objects;
create policy esr_restaurant_images_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'restaurant-images' and public.is_admin());
drop policy if exists esr_restaurant_images_admin_update on storage.objects;
create policy esr_restaurant_images_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'restaurant-images' and public.is_admin())
  with check (bucket_id = 'restaurant-images' and public.is_admin());
drop policy if exists esr_restaurant_images_admin_delete on storage.objects;
create policy esr_restaurant_images_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'restaurant-images' and public.is_admin());

-- Report any remaining storage write policy that is not limited to a bucket (it would still let
-- users write to restaurant-images). Nothing is changed for these: review the notice output.
do $$
declare
  p record;
begin
  for p in
    select policyname, cmd from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) not like '%bucket_id%'
  loop
    raise notice 'Review: storage policy "%" (%) is not limited to a bucket.', p.policyname, p.cmd;
  end loop;
end $$;

commit;
