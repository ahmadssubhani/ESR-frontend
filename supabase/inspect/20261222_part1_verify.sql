-- Read-only checks after running 20261222120000_portal_hardening_part1.sql.
-- Run as one query in the Supabase SQL editor. Every row should show ok = true.
-- (Changes nothing.)

with checks(check_name, ok, detail) as (
  -- 0. Policy backup: the 6 dropped policies were copied first.
  select 'policy backup has the 6 part-1 policies',
         (select count(*) from esr_private.policy_backup where migration = 'part1') = 6,
         (select count(*) from esr_private.policy_backup where migration = 'part1')::text
  union all
  -- 1. Helpers.
  select 'esr_is_trusted_writer() exists',
         to_regprocedure('public.esr_is_trusted_writer()') is not null, null
  union all
  -- 2. Offer approval.
  select 'offers.approval_state column',
         exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'offers' and column_name = 'approval_state'), null
  union all
  select 'approval_state matches approval_status on every offer',
         not exists (select 1 from public.offers where (approval_state = 'approved') <> approval_status),
         (select string_agg(approval_state || ':' || n, ', ') from (select approval_state, count(*) n from public.offers group by 1) s)
  union all
  select 'offers guard trigger',
         exists (select 1 from pg_trigger where tgname = 'esr_offers_guard' and not tgisinternal), null
  union all
  -- 3, 4, 5. Guards.
  select 'restaurants guard trigger', exists (select 1 from pg_trigger where tgname = 'esr_restaurants_guard'), null
  union all
  select 'profiles insert guard trigger', exists (select 1 from pg_trigger where tgname = 'esr_profiles_insert_guard'), null
  union all
  select 'user_coupons guard trigger', exists (select 1 from pg_trigger where tgname = 'esr_user_coupons_guard'), null
  union all
  -- 5b. Claim terms.
  select 'user_coupons has the 4 saved-term columns',
         (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'user_coupons'
            and column_name in ('discount_percent', 'minimum_bill', 'maximum_saving', 'expires_at')) = 4, null
  union all
  select 'claim terms trigger', exists (select 1 from pg_trigger where tgname = 'esr_user_coupons_terms'), null
  union all
  select 'every claim has saved terms (backfill)',
         not exists (select 1 from public.user_coupons where expires_at is null or minimum_bill is null),
         (select count(*) filter (where expires_at is not null) || ' of ' || count(*) || ' claims filled' from public.user_coupons)
  union all
  -- 6. Owner write policies gone, owner read policies in place.
  select 'old owner write policies removed',
         not exists (select 1 from pg_policies where schemaname = 'public' and policyname in (
           'Owners can manage own restaurant', 'restaurants_restaurant_profile', 'Owners can manage own offers',
           'offers_restaurant_profile', 'Owners can manage menu images', 'Users can insert own redemptions')), null
  union all
  select 'owner read policies created',
         (select count(*) from pg_policies where schemaname = 'public' and policyname in ('restaurants_workspace_read', 'offers_workspace_read')) = 2, null
  union all
  -- 7. Restaurant images.
  select 'restaurant-images bucket: 1 MB, JPG/PNG/WebP',
         exists (select 1 from storage.buckets where id = 'restaurant-images' and file_size_limit = 1048576
                   and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']), null
  union all
  select 'five-photo limit trigger', exists (select 1 from pg_trigger where tgname = 'esr_restaurant_images_limit'), null
  union all
  -- 8. Menu constraints.
  select 'menu constraints validated',
         (select count(*) from pg_constraint where conname in ('menu_items_price_nonnegative', 'menu_items_name_present') and convalidated) = 2, null
  union all
  -- 9. Notifications.
  select 'notifications table with RLS',
         exists (select 1 from pg_class where oid = to_regclass('public.notifications') and relrowsecurity), null
  union all
  select 'notifications in realtime',
         exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'), null
  union all
  select 'notification triggers (4)',
         (select count(*) from pg_trigger where tgname in ('esr_notify_on_claim', 'esr_notify_on_review', 'esr_notify_on_review_reply', 'esr_notify_on_offer')) = 4, null
  union all
  -- 10. Demo restaurant hidden.
  select 'Juniper & Ember hidden (needs_review)',
         (select needs_review from public.restaurants where id = 'd0214d6d-5d22-43b7-aa32-13400d7129a3') is true, null
  union all
  -- Nothing was lost.
  select 'row counts (compare with the backup: offers 8, user_coupons 6, restaurants 609)',
         true,
         (select 'offers ' || (select count(*) from public.offers) || ', user_coupons ' || (select count(*) from public.user_coupons)
            || ', restaurants ' || (select count(*) from public.restaurants) || ', profiles ' || (select count(*) from public.profiles))
)
select check_name, ok, detail from checks;
