-- ESR restaurant portal hardening, part 2 of 2.
--
-- Run AFTER the new main-site code is deployed (it sends menu, image, review-reply and file uploads
-- through server routes that use the service-role key). Do not run it while the old portal is live:
-- the old portal writes menu items and restaurant images straight from the browser.
-- Undo: supabase/rollbacks/20261222130000_portal_hardening_part2.rollback.sql

begin;

-- Menu items: owners read their own (including unavailable dishes); only the server and admins write.
drop policy if exists menu_items_restaurant_write on public.menu_items;
drop policy if exists menu_items_workspace_read on public.menu_items;
create policy menu_items_workspace_read on public.menu_items for select
  using (public.is_restaurant_for(restaurant_id));
drop policy if exists menu_items_admin_write on public.menu_items;
create policy menu_items_admin_write on public.menu_items for all
  using (public.is_admin()) with check (public.is_admin());

-- Restaurant image records: public read stays; only the server and admins write.
drop policy if exists restaurant_images_restaurant_write on public.restaurant_images;
drop policy if exists restaurant_images_admin_write on public.restaurant_images;
create policy restaurant_images_admin_write on public.restaurant_images for all
  using (public.is_admin()) with check (public.is_admin());

-- Review replies: public read stays; only the server and admins write.
drop policy if exists review_responses_restaurant_write on public.review_responses;
drop policy if exists review_responses_admin_write on public.review_responses;
create policy review_responses_admin_write on public.review_responses for all
  using (public.is_admin()) with check (public.is_admin());

-- Files in the restaurant-images bucket: public read stays; uploads and deletes only by the
-- server (service role bypasses these policies) and admins.
drop policy if exists restaurant_images_workspace_insert on storage.objects;
drop policy if exists restaurant_images_workspace_update on storage.objects;
drop policy if exists restaurant_images_workspace_delete on storage.objects;
drop policy if exists restaurant_images_admin_insert on storage.objects;
create policy restaurant_images_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'restaurant-images' and public.is_admin());
drop policy if exists restaurant_images_admin_update on storage.objects;
create policy restaurant_images_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'restaurant-images' and public.is_admin())
  with check (bucket_id = 'restaurant-images' and public.is_admin());
drop policy if exists restaurant_images_admin_delete on storage.objects;
create policy restaurant_images_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'restaurant-images' and public.is_admin());

commit;
