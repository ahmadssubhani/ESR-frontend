-- Undo for supabase/migrations/20261222120000_portal_hardening_part1.sql
-- Restores the previous behaviour. Data kept: offers keep their approval_status (synced), all rows stay.
-- Data lost on undo: the notifications table and its rows, and the new offer review columns
-- (approval_state, approval_note, reviewed_at, reviewed_by). Rejected offers stay hidden
-- (approval_status = false). The terms saved on each claim (user_coupons.discount_percent,
-- minimum_bill, maximum_saving, expires_at) are dropped; vouchers then follow the offer again.

begin;

-- 10. Demo restaurant visible again (only if you want it back).
update public.restaurants set needs_review = false where id = 'd0214d6d-5d22-43b7-aa32-13400d7129a3';

-- 9. Notifications.
drop trigger if exists esr_notify_on_offer on public.offers;
drop trigger if exists esr_notify_on_review_reply on public.review_responses;
drop trigger if exists esr_notify_on_review on public.reviews;
drop trigger if exists esr_notify_on_claim on public.user_coupons;
drop function if exists public.esr_notify_on_offer();
drop function if exists public.esr_notify_on_review_reply();
drop function if exists public.esr_notify_on_review();
drop function if exists public.esr_notify_on_claim();
drop function if exists public.esr_notify_restaurant(uuid, text, text, text, text);
drop table if exists public.notifications;

-- 8. Menu constraints.
alter table public.menu_items drop constraint if exists menu_items_name_present;
alter table public.menu_items drop constraint if exists menu_items_price_nonnegative;

-- 7. Images.
drop trigger if exists esr_restaurant_images_limit on public.restaurant_images;
drop function if exists public.esr_restaurant_images_limit();
update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'restaurant-images';

-- 6. Policies exactly as they were live (captured by the migration before it dropped them).
drop policy if exists restaurants_workspace_read on public.restaurants;
drop policy if exists offers_workspace_read on public.offers;

do $$
declare
  p record;
  role_list text;
begin
  for p in select * from esr_private.policy_backup where migration = 'part1' order by id loop
    select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ')
      into role_list from unnest(p.roles) as r;
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    execute format('create policy %I on %I.%I as %s for %s to %s%s%s',
      p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, role_list,
      case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
      case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end);
  end loop;
end $$;

-- 5b. Terms saved on claims.
drop trigger if exists esr_user_coupons_terms on public.user_coupons;
drop function if exists public.esr_user_coupons_terms();
drop function if exists public.esr_offer_discount_percent(public.offers);
alter table public.user_coupons drop column if exists expires_at;
alter table public.user_coupons drop column if exists maximum_saving;
alter table public.user_coupons drop column if exists minimum_bill;
alter table public.user_coupons drop column if exists discount_percent;

-- 5, 4, 3. Guards.
drop trigger if exists esr_user_coupons_guard on public.user_coupons;
drop function if exists public.esr_user_coupons_guard();
drop trigger if exists esr_profiles_insert_guard on public.profiles;
drop function if exists public.esr_profiles_insert_guard();
drop trigger if exists esr_restaurants_guard on public.restaurants;
drop function if exists public.esr_restaurants_guard();

-- 2. Offer approval columns (approval_status already holds the right value).
drop trigger if exists esr_offers_guard on public.offers;
drop function if exists public.esr_offers_guard();
drop index if exists public.offers_approval_state_idx;
alter table public.offers drop constraint if exists offers_approval_state_check;
alter table public.offers drop column if exists reviewed_by;
alter table public.offers drop column if exists reviewed_at;
alter table public.offers drop column if exists approval_note;
alter table public.offers drop column if exists approval_state;

-- 1. Helpers.
drop function if exists public.esr_is_trusted_writer();
drop function if exists public.esr_request_role();

-- 0. The policy backup is kept (it is needed to undo parts 2 and 3 as well). Once every part has
--    been undone and you no longer need it:  drop schema esr_private cascade;

commit;
