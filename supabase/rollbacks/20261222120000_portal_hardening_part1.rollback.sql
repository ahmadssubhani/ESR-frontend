-- Undo for supabase/migrations/20261222120000_portal_hardening_part1.sql
-- Restores the previous behaviour. Data kept: offers keep their approval_status (synced), all rows stay.
-- Data lost on undo: the notifications table and its rows, and the new offer review columns
-- (approval_state, approval_note, reviewed_at, reviewed_by). Rejected offers stay hidden
-- (approval_status = false).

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

-- 6. Policies as they were (recreate only those listed as existing in the pre-migration policy dump).
drop policy if exists restaurants_workspace_read on public.restaurants;
drop policy if exists offers_workspace_read on public.offers;

drop policy if exists restaurants_restaurant_profile on public.restaurants;
create policy restaurants_restaurant_profile on public.restaurants for all
  using (public.is_restaurant_for(id)) with check (public.is_restaurant_for(id));

drop policy if exists offers_restaurant_profile on public.offers;
create policy offers_restaurant_profile on public.offers for all
  using (public.is_restaurant_for(restaurant_id)) with check (public.is_restaurant_for(restaurant_id));

drop policy if exists "Owners can manage own restaurant" on public.restaurants;
create policy "Owners can manage own restaurant" on public.restaurants for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "Owners can manage own offers" on public.offers;
create policy "Owners can manage own offers" on public.offers for all
  using (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid()))
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid()));

drop policy if exists "Owners can manage menu images" on public.restaurant_menu_images;
create policy "Owners can manage menu images" on public.restaurant_menu_images for all
  using (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid()))
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid()));

drop policy if exists "Users can insert own redemptions" on public.user_coupons;
create policy "Users can insert own redemptions" on public.user_coupons for insert
  with check (user_id = auth.uid() and public.is_customer_account());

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

commit;
