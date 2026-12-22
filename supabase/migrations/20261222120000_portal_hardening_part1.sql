-- ESR restaurant portal hardening, part 1 of 2.
--
-- Run BEFORE deploying the new portal code. Everything here is additive or compatible with the
-- currently deployed main site and admin panel:
--   * server routes write with the service-role key and are treated as trusted;
--   * admins (profiles.role = 'admin') are treated as trusted;
--   * the deployed portal still writes menu_items / restaurant_images / storage directly from the
--     browser: those policies are left alone here and tightened in part 2, after the deploy.
-- Undo: supabase/rollbacks/20261222120000_portal_hardening_part1.rollback.sql

begin;

-- ---------------------------------------------------------------------------------------------
-- 0. Private copy of every policy this migration (or part 2/3) drops, so the undo scripts can
--    recreate them exactly as they were live. Not exposed through the API.
-- ---------------------------------------------------------------------------------------------
create schema if not exists esr_private;
revoke all on schema esr_private from public, anon, authenticated;

create table if not exists esr_private.policy_backup (
  id bigserial primary key,
  migration text not null,
  captured_at timestamptz not null default now(),
  schemaname name not null,
  tablename name not null,
  policyname name not null,
  permissive text not null,
  roles name[] not null,
  cmd text not null,
  qual text,
  with_check text,
  unique (migration, schemaname, tablename, policyname)
);

insert into esr_private.policy_backup (migration, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check)
select 'part1', schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname, tablename, policyname) in (
  ('public', 'restaurants', 'Owners can manage own restaurant'),
  ('public', 'restaurants', 'restaurants_restaurant_profile'),
  ('public', 'offers', 'Owners can manage own offers'),
  ('public', 'offers', 'offers_restaurant_profile'),
  ('public', 'restaurant_menu_images', 'Owners can manage menu images'),
  ('public', 'user_coupons', 'Users can insert own redemptions')
)
on conflict (migration, schemaname, tablename, policyname) do nothing;

-- ---------------------------------------------------------------------------------------------
-- 1. Who is calling? Service role / direct SQL / admins are trusted; anon and signed-in users not.
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_request_role()
returns text language sql stable set search_path = public as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
$$;

create or replace function public.esr_is_trusted_writer()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.esr_request_role(), 'none') not in ('anon', 'authenticated') or public.is_admin();
$$;

grant execute on function public.esr_request_role() to anon, authenticated, service_role;
grant execute on function public.esr_is_trusted_writer() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. Offer approval: pending / approved / rejected (approval_status stays in sync for old code).
-- ---------------------------------------------------------------------------------------------
alter table public.offers add column if not exists approval_state text;
alter table public.offers add column if not exists approval_note text;
alter table public.offers add column if not exists reviewed_at timestamptz;
alter table public.offers add column if not exists reviewed_by uuid references public.profiles(id) on delete set null;

-- Existing approved offers stay live.
update public.offers
set approval_state = case when approval_status then 'approved' else 'pending' end
where approval_state is null;

alter table public.offers alter column approval_state set default 'pending';
alter table public.offers alter column approval_state set not null;
alter table public.offers drop constraint if exists offers_approval_state_check;
alter table public.offers add constraint offers_approval_state_check
  check (approval_state in ('pending', 'approved', 'rejected'));

create index if not exists offers_approval_state_idx on public.offers (approval_state) where approval_state = 'pending';

create or replace function public.esr_offers_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  trusted boolean := public.esr_is_trusted_writer();
begin
  if tg_op = 'INSERT' then
    if not trusted then
      -- Signed-in users can never create an approved, bumper or pre-reviewed offer.
      new.approval_state := 'pending';
      new.approval_status := false;
      new.is_bumper := false;
      new.reviewed_at := null;
      new.reviewed_by := null;
      new.approval_note := null;
    else
      -- Old writers only set approval_status; new writers set approval_state.
      if new.approval_state = 'pending' and new.approval_status then
        new.approval_state := 'approved';
      end if;
      new.approval_status := (new.approval_state = 'approved');
    end if;
    return new;
  end if;

  -- UPDATE
  if not trusted then
    if new.approval_state is distinct from old.approval_state
       or new.approval_status is distinct from old.approval_status
       or new.is_bumper is distinct from old.is_bumper
       or new.reviewed_at is distinct from old.reviewed_at
       or new.reviewed_by is distinct from old.reviewed_by
       or new.approval_note is distinct from old.approval_note
       or new.restaurant_id is distinct from old.restaurant_id then
      raise exception 'Offer approval is managed by ESR administrators.' using errcode = '42501';
    end if;
    -- Changing name, discount, terms or dates sends an approved or rejected offer back to review.
    if old.approval_state <> 'pending' and (
         new.name is distinct from old.name
      or new.discount_percent is distinct from old.discount_percent
      or new.minimum_bill is distinct from old.minimum_bill
      or new.maximum_saving is distinct from old.maximum_saving
      or new.original_price is distinct from old.original_price
      or new.discounted_price is distinct from old.discounted_price
      or new.description is distinct from old.description
      or new.valid_from is distinct from old.valid_from
      or new.valid_till is distinct from old.valid_till) then
      new.approval_state := 'pending';
      new.approval_status := false;
      new.reviewed_at := null;
      new.reviewed_by := null;
    end if;
  else
    if new.approval_state is distinct from old.approval_state then
      new.approval_status := (new.approval_state = 'approved');
    elsif new.approval_status is distinct from old.approval_status then
      new.approval_state := case
        when new.approval_status then 'approved'
        when old.approval_state = 'rejected' then 'rejected'
        else 'pending'
      end;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists esr_offers_guard on public.offers;
create trigger esr_offers_guard
before insert or update on public.offers
for each row execute function public.esr_offers_guard();

-- ---------------------------------------------------------------------------------------------
-- 3. Restaurants: signed-in users cannot create, delete, or change admin-managed columns.
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_restaurants_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.esr_is_trusted_writer() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Restaurants are created by ESR.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Restaurants can only be removed by ESR administrators.' using errcode = '42501';
  end if;
  if new.id is distinct from old.id
     or new.owner_id is distinct from old.owner_id
     or new.is_featured is distinct from old.is_featured
     or new.needs_review is distinct from old.needs_review
     or new.source is distinct from old.source
     or new.source_note is distinct from old.source_note
     or new.google_place_id is distinct from old.google_place_id
     or new.fsq_place_id is distinct from old.fsq_place_id
     or new.geoapify_place_id is distinct from old.geoapify_place_id
     or new.dedupe_key is distinct from old.dedupe_key
     or new.created_at is distinct from old.created_at then
    raise exception 'This restaurant field is managed by ESR administrators.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists esr_restaurants_guard on public.restaurants;
create trigger esr_restaurants_guard
before insert or update or delete on public.restaurants
for each row execute function public.esr_restaurants_guard();

-- ---------------------------------------------------------------------------------------------
-- 4. Profiles: the existing update protection also applies to INSERT.
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_profiles_insert_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.esr_is_trusted_writer() and (
       coalesce(new.role, 'customer') not in ('customer', 'diner')
    or new.restaurant_id is not null
    or coalesce(new.status, 'active') <> 'active') then
    raise exception 'Profile role, restaurant assignment, and status are managed by ESR administrators.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists esr_profiles_insert_guard on public.profiles;
create trigger esr_profiles_insert_guard
before insert on public.profiles
for each row execute function public.esr_profiles_insert_guard();

-- ---------------------------------------------------------------------------------------------
-- 5. Discount claims: only the server creates and verifies them.
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_user_coupons_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.esr_is_trusted_writer() then
    raise exception 'Discount codes are issued and verified by ESR.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists esr_user_coupons_guard on public.user_coupons;
create trigger esr_user_coupons_guard
before insert or update or delete on public.user_coupons
for each row execute function public.esr_user_coupons_guard();

-- ---------------------------------------------------------------------------------------------
-- 5b. Each claim keeps the terms it was claimed under (discount, minimum bill, maximum saving,
--     expiry), so later edits, pauses or re-approval of the offer do not change a diner's voucher.
--     Filled from the offer on every insert; existing claims are backfilled from today's offer.
-- ---------------------------------------------------------------------------------------------
alter table public.user_coupons add column if not exists discount_percent numeric;
alter table public.user_coupons add column if not exists minimum_bill numeric;
alter table public.user_coupons add column if not exists maximum_saving numeric;
alter table public.user_coupons add column if not exists expires_at timestamptz;

create or replace function public.esr_offer_discount_percent(o public.offers)
returns numeric language sql immutable as $$
  select coalesce(
    o.discount_percent,
    case when o.original_price > 0 then round((1 - o.discounted_price / o.original_price) * 100, 2) end
  );
$$;

create or replace function public.esr_user_coupons_terms()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o public.offers;
begin
  select * into o from public.offers where id = new.offer_id;
  if found then
    new.discount_percent := coalesce(new.discount_percent, public.esr_offer_discount_percent(o));
    new.minimum_bill := coalesce(new.minimum_bill, o.minimum_bill, 0);
    new.maximum_saving := coalesce(new.maximum_saving, o.maximum_saving);
    new.expires_at := coalesce(new.expires_at, o.valid_till);
  end if;
  return new;
end;
$$;

drop trigger if exists esr_user_coupons_terms on public.user_coupons;
create trigger esr_user_coupons_terms
before insert on public.user_coupons
for each row execute function public.esr_user_coupons_terms();

update public.user_coupons uc
set discount_percent = public.esr_offer_discount_percent(o),
    minimum_bill = coalesce(o.minimum_bill, 0),
    maximum_saving = o.maximum_saving,
    expires_at = o.valid_till
from public.offers o
where o.id = uc.offer_id
  and uc.discount_percent is null
  and uc.minimum_bill is null
  and uc.expires_at is null;

-- ---------------------------------------------------------------------------------------------
-- 6. Owner write policies on restaurants / offers / menu images go: the server does those writes.
--    Owners keep read access to their own rows (including paused / pending ones).
-- ---------------------------------------------------------------------------------------------
drop policy if exists "Owners can manage own restaurant" on public.restaurants;
drop policy if exists restaurants_restaurant_profile on public.restaurants;
drop policy if exists restaurants_workspace_read on public.restaurants;
create policy restaurants_workspace_read on public.restaurants for select
  using (public.is_restaurant_for(id));

drop policy if exists "Owners can manage own offers" on public.offers;
drop policy if exists offers_restaurant_profile on public.offers;
drop policy if exists offers_workspace_read on public.offers;
create policy offers_workspace_read on public.offers for select
  using (public.is_restaurant_for(restaurant_id));

drop policy if exists "Owners can manage menu images" on public.restaurant_menu_images;
drop policy if exists "Users can insert own redemptions" on public.user_coupons;

-- ---------------------------------------------------------------------------------------------
-- 7. Restaurant images: 1 MB, JPG / PNG / WebP (enforced by storage), at most 5 per restaurant.
-- ---------------------------------------------------------------------------------------------
update storage.buckets
set file_size_limit = 1048576,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'restaurant-images';

create or replace function public.esr_restaurant_images_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('restaurant_images:' || new.restaurant_id::text));
  if (select count(*) from public.restaurant_images where restaurant_id = new.restaurant_id) >= 5 then
    raise exception 'A restaurant can have at most 5 images.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists esr_restaurant_images_limit on public.restaurant_images;
create trigger esr_restaurant_images_limit
before insert on public.restaurant_images
for each row execute function public.esr_restaurant_images_limit();

-- ---------------------------------------------------------------------------------------------
-- 8. Menu item sanity (existing rows were checked: all pass).
-- ---------------------------------------------------------------------------------------------
alter table public.menu_items drop constraint if exists menu_items_price_nonnegative;
alter table public.menu_items add constraint menu_items_price_nonnegative check (price >= 0) not valid;
alter table public.menu_items validate constraint menu_items_price_nonnegative;
alter table public.menu_items drop constraint if exists menu_items_name_present;
alter table public.menu_items add constraint menu_items_name_present
  check (length(btrim(name)) between 1 and 120) not valid;
alter table public.menu_items validate constraint menu_items_name_present;

-- ---------------------------------------------------------------------------------------------
-- 9. Notifications (bell). Created by database triggers so the main site and the admin panel
--    produce the same notifications. A failure here never blocks the original write.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'claim_created', 'claim_verified', 'review_created', 'review_reply',
    'offer_submitted', 'offer_approved', 'offer_rejected', 'offer_new'
  )),
  title text not null,
  body text,
  href text,
  restaurant_id uuid references public.restaurants(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
drop policy if exists notifications_own_read on public.notifications;
create policy notifications_own_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
drop policy if exists notifications_own_update on public.notifications;
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object or undefined_object then null;
end $$;

create or replace function public.esr_notify_restaurant(target uuid, kind text, heading text, message text, link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, title, body, href, restaurant_id)
  select p.id, kind, heading, message, link, target
  from public.profiles p
  where p.restaurant_id = target and p.role = 'restaurant' and p.status = 'active';
end;
$$;

create or replace function public.esr_notify_on_claim()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o record;
  diner text;
begin
  begin
    select id, name, restaurant_id into o from public.offers where id = new.offer_id;
    if o.id is null then return new; end if;
    if tg_op = 'INSERT' then
      select coalesce(full_name, 'A diner') into diner from public.profiles where id = new.user_id;
      perform public.esr_notify_restaurant(o.restaurant_id, 'claim_created', 'New discount claimed',
        coalesce(diner, 'A diner') || ' claimed "' || o.name || '".', '/restaurant/discounts');
    elsif new.status = 'verified' and old.status is distinct from 'verified' then
      insert into public.notifications (user_id, type, title, body, href, restaurant_id)
      select new.user_id, 'claim_verified', 'Discount applied',
        'Your discount "' || o.name || '" at ' || r.name || ' was applied'
          || case when new.saving_amount is not null
               then '. You saved PKR ' || to_char(round(new.saving_amount), 'FM999,999,999') || '.' else '.' end,
        '/user/vouchers', o.restaurant_id
      from public.restaurants r where r.id = o.restaurant_id;
    end if;
  exception when others then
    raise warning 'esr_notify_on_claim failed: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists esr_notify_on_claim on public.user_coupons;
create trigger esr_notify_on_claim
after insert or update of status on public.user_coupons
for each row execute function public.esr_notify_on_claim();

create or replace function public.esr_notify_on_review()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  diner text;
begin
  begin
    select coalesce(full_name, 'A diner') into diner from public.profiles where id = new.user_id;
    perform public.esr_notify_restaurant(new.restaurant_id, 'review_created', 'New review',
      coalesce(diner, 'A diner') || ' rated you ' || coalesce(to_char(new.rating_overall, 'FM9.0'), '') || ' out of 5.',
      '/restaurant/reviews');
  exception when others then
    raise warning 'esr_notify_on_review failed: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists esr_notify_on_review on public.reviews;
create trigger esr_notify_on_review
after insert on public.reviews
for each row execute function public.esr_notify_on_review();

create or replace function public.esr_notify_on_review_reply()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.notifications (user_id, type, title, body, href, restaurant_id)
    select rv.user_id, 'review_reply', r.name || ' replied to your review', left(new.response, 160), '/user/reviews', r.id
    from public.reviews rv join public.restaurants r on r.id = rv.restaurant_id
    where rv.id = new.review_id and rv.user_id is not null;
  exception when others then
    raise warning 'esr_notify_on_review_reply failed: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists esr_notify_on_review_reply on public.review_responses;
create trigger esr_notify_on_review_reply
after insert on public.review_responses
for each row execute function public.esr_notify_on_review_reply();

create or replace function public.esr_notify_on_offer()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  restaurant_name text;
  became_live boolean;
begin
  begin
    select name into restaurant_name from public.restaurants where id = new.restaurant_id;
    if tg_op = 'INSERT' and new.approval_state = 'pending' then
      insert into public.notifications (user_id, type, title, body, href, restaurant_id)
      select p.id, 'offer_submitted', 'Offer waiting for approval',
        coalesce(restaurant_name, 'A restaurant') || ' submitted "' || new.name || '".', '/admin/offers', new.restaurant_id
      from public.profiles p where p.role = 'admin';
    elsif tg_op = 'UPDATE' and new.approval_state is distinct from old.approval_state then
      if new.approval_state = 'approved' then
        perform public.esr_notify_restaurant(new.restaurant_id, 'offer_approved', 'Offer approved',
          '"' || new.name || '" is approved and visible to diners.', '/restaurant/offers');
      elsif new.approval_state = 'rejected' then
        perform public.esr_notify_restaurant(new.restaurant_id, 'offer_rejected', 'Offer not approved',
          '"' || new.name || '" was not approved' || coalesce(': ' || new.approval_note, '.'), '/restaurant/offers');
      elsif new.approval_state = 'pending' then
        insert into public.notifications (user_id, type, title, body, href, restaurant_id)
        select p.id, 'offer_submitted', 'Offer waiting for approval',
          coalesce(restaurant_name, 'A restaurant') || ' changed "' || new.name || '".', '/admin/offers', new.restaurant_id
        from public.profiles p where p.role = 'admin';
      end if;
    end if;

    -- Tell diners who saved the restaurant when an offer becomes live.
    became_live := new.approval_state = 'approved' and new.status = 'active' and new.valid_till > now()
      and (tg_op = 'INSERT' or old.approval_state is distinct from 'approved' or old.status is distinct from 'active');
    if became_live then
      insert into public.notifications (user_id, type, title, body, href, restaurant_id)
      select f.user_id, 'offer_new', 'New offer at ' || coalesce(restaurant_name, 'a saved restaurant'),
        new.name, '/user/offers#restaurant/' || new.restaurant_id, new.restaurant_id
      from public.restaurant_follows f where f.restaurant_id = new.restaurant_id;
    end if;
  exception when others then
    raise warning 'esr_notify_on_offer failed: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists esr_notify_on_offer on public.offers;
create trigger esr_notify_on_offer
after insert or update on public.offers
for each row execute function public.esr_notify_on_offer();

-- ---------------------------------------------------------------------------------------------
-- 10. Hide the made-up demo restaurant "Juniper & Ember Kitchen" (owner cannot undo: column is
--     admin-managed). Nothing is deleted.
-- ---------------------------------------------------------------------------------------------
update public.restaurants set needs_review = true where id = 'd0214d6d-5d22-43b7-aa32-13400d7129a3';

commit;
