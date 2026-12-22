-- ESR storage hardening, part 3 of 3: ads, review-images, feed-stories.
--
-- Who writes to these buckets today (both repos):
--   ads            admin panel, AdsAdmin.tsx, browser upload as the admin       -> admin only
--   review-images  main site ReviewComposer.tsx: <user id>/<file>                -> own folder only
--                  main site RedemptionFlow.tsx: reviews/<offer id>/<file>       -> path changed to
--                  <user id>/<file> in the new code; deploy that BEFORE this part
--                  (admin repo has the same two components in its diner-site copy)
--   feed-stories   no file uploads in either repo (stories store a link only)   -> own folder only
-- Nothing in either repo deletes files in these buckets from the browser today.
--
-- Run AFTER the main site with the RedemptionFlow path fix is deployed. Requires part 1.
-- Undo: supabase/rollbacks/20261222140000_storage_hardening_part3.rollback.sql

begin;

-- Capture, then drop, every write policy on the three buckets (whatever its name).
do $$
declare
  p record;
  expr text;
begin
  for p in
    select * from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '''(ads|review-images|feed-stories)'''
      and policyname not like 'esr\_ads\_%'
      and policyname not like 'esr\_review\_images\_%'
      and policyname not like 'esr\_feed\_stories\_%'
  loop
    expr := coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '');
    if expr ~ '''(restaurant-images|avatars)''' then
      raise exception 'Policy "%" covers several buckets. Review it by hand.', p.policyname;
    end if;
    insert into esr_private.policy_backup (migration, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check)
    values ('part3', p.schemaname, p.tablename, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check)
    on conflict (migration, schemaname, tablename, policyname) do nothing;
    execute format('drop policy %I on storage.objects', p.policyname);
    raise notice 'Dropped storage policy "%" (%).', p.policyname, p.cmd;
  end loop;
end $$;

-- ads: admins only.
create policy esr_ads_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ads' and public.is_admin());
create policy esr_ads_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'ads' and public.is_admin())
  with check (bucket_id = 'ads' and public.is_admin());
create policy esr_ads_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ads' and public.is_admin());

-- review-images and feed-stories: a signed-in user writes only inside the folder named by their
-- own user id; admins can remove any file (moderation).
create policy esr_review_images_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'review-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy esr_review_images_own_update on storage.objects for update to authenticated
  using (bucket_id = 'review-images' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'review-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy esr_review_images_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'review-images'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy esr_feed_stories_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'feed-stories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy esr_feed_stories_own_update on storage.objects for update to authenticated
  using (bucket_id = 'feed-stories' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'feed-stories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy esr_feed_stories_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'feed-stories'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

commit;
