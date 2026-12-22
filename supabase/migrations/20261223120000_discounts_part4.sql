-- ESR discounts, part 4: a discount at every restaurant, a review for every coupon, and one
-- coupon per restaurant per 24 hours.
--
-- Run BEFORE deploying the code that uses it. Everything here is additive and keeps the currently
-- deployed sites working:
--   * new settings table (default discount range, coupon lifetime, waiting time, promo pushes);
--   * offers.is_esr_default marks the ESR default offer a restaurant gets the first time a diner
--     avails a discount there (no default offers are created by this script);
--   * user_coupons gets restaurant_id (filled for every existing claim) and review_id;
--   * the database refuses a second coupon at the same restaurant within the waiting time, and a
--     second review of the same restaurant by the same diner within that time;
--   * voucher codes become short (ESR-12345) and are unique per restaurant among recent claims,
--     so the global unique index on voucher_code is replaced by a plain index.
-- Nothing is deleted. Undo: supabase/rollbacks/20261223120000_discounts_part4.rollback.sql

begin;

-- ---------------------------------------------------------------------------------------------
-- 1. Settings the ESR admin can change in the admin panel. One row.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.esr_settings (
  id boolean primary key default true check (id),
  default_min_percent numeric(5,2) not null default 5,
  default_max_percent numeric(5,2) not null default 25,
  default_coupon_minutes integer not null default 60,
  claim_cooldown_hours integer not null default 24,
  daily_promo_push boolean not null default false,
  last_promo_push_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  constraint esr_settings_percent_range
    check (default_min_percent >= 1 and default_max_percent <= 90 and default_min_percent <= default_max_percent),
  constraint esr_settings_coupon_minutes check (default_coupon_minutes between 5 and 1440),
  constraint esr_settings_cooldown_hours check (claim_cooldown_hours between 1 and 168)
);

insert into public.esr_settings (id) values (true) on conflict (id) do nothing;

alter table public.esr_settings enable row level security;
drop policy if exists esr_settings_public_read on public.esr_settings;
create policy esr_settings_public_read on public.esr_settings for select to anon, authenticated using (true);
-- Diners see the discount rules; only the server (after an admin check) or SQL can change them.
revoke all on public.esr_settings from anon, authenticated;
grant select (default_min_percent, default_max_percent, default_coupon_minutes, claim_cooldown_hours)
  on public.esr_settings to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. ESR default offers: at most one per restaurant.
-- ---------------------------------------------------------------------------------------------
alter table public.offers add column if not exists is_esr_default boolean not null default false;
create unique index if not exists offers_one_esr_default_per_restaurant
  on public.offers (restaurant_id) where is_esr_default;

-- ---------------------------------------------------------------------------------------------
-- 3. Claims: which restaurant, and which review unlocked the coupon.
-- ---------------------------------------------------------------------------------------------
alter table public.user_coupons add column if not exists restaurant_id uuid references public.restaurants(id) on delete set null;
alter table public.user_coupons add column if not exists review_id uuid references public.reviews(id) on delete set null;

update public.user_coupons uc
set restaurant_id = o.restaurant_id
from public.offers o
where o.id = uc.offer_id and uc.restaurant_id is null;

create unique index if not exists user_coupons_review_id_key on public.user_coupons (review_id) where review_id is not null;
create index if not exists user_coupons_user_restaurant_used_idx on public.user_coupons (user_id, restaurant_id, used_at desc);
create index if not exists user_coupons_restaurant_code_idx on public.user_coupons (restaurant_id, voucher_code);

-- Short codes repeat over time, so the global unique index goes (the server picks a code no
-- recent claim at the same restaurant uses). Existing codes are untouched.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'user_coupons_voucher_code_key'
             and conrelid = 'public.user_coupons'::regclass) then
    alter table public.user_coupons drop constraint user_coupons_voucher_code_key;
  else
    drop index if exists public.user_coupons_voucher_code_key;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 4. One coupon per diner per restaurant within the waiting time (default 24 hours).
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_claim_cooldown_hours()
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select claim_cooldown_hours from public.esr_settings where id), 24);
$$;

create or replace function public.esr_user_coupons_rules()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  wait_hours integer := public.esr_claim_cooldown_hours();
  last_claim timestamptz;
begin
  if new.restaurant_id is null then
    select o.restaurant_id into new.restaurant_id from public.offers o where o.id = new.offer_id;
  end if;
  if new.restaurant_id is null or new.user_id is null then
    return new;
  end if;
  -- Two requests at once (double click, two phones) wait for each other here.
  perform pg_advisory_xact_lock(hashtextextended('esr-claim:' || new.user_id::text || ':' || new.restaurant_id::text, 0));
  select max(uc.used_at) into last_claim
  from public.user_coupons uc
  where uc.user_id = new.user_id and uc.restaurant_id = new.restaurant_id;
  if last_claim is not null and last_claim > now() - make_interval(hours => wait_hours) then
    raise exception 'ESR_CLAIM_COOLDOWN'
      using errcode = 'P0001',
            detail = to_char((last_claim + make_interval(hours => wait_hours)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;
  return new;
end;
$$;

drop trigger if exists esr_user_coupons_rules on public.user_coupons;
create trigger esr_user_coupons_rules
before insert on public.user_coupons
for each row execute function public.esr_user_coupons_rules();

-- ---------------------------------------------------------------------------------------------
-- 5. One review per diner per restaurant within the same waiting time.
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_reviews_daily_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  wait_hours integer := public.esr_claim_cooldown_hours();
  last_review timestamptz;
begin
  if new.user_id is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('esr-review:' || new.user_id::text || ':' || new.restaurant_id::text, 0));
  select max(r.created_at) into last_review
  from public.reviews r
  where r.user_id = new.user_id and r.restaurant_id = new.restaurant_id;
  if last_review is not null and last_review > now() - make_interval(hours => wait_hours) then
    raise exception 'ESR_REVIEW_COOLDOWN'
      using errcode = 'P0001',
            detail = to_char((last_review + make_interval(hours => wait_hours)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;
  return new;
end;
$$;

drop trigger if exists esr_reviews_daily_limit on public.reviews;
create trigger esr_reviews_daily_limit
before insert on public.reviews
for each row execute function public.esr_reviews_daily_limit();

-- ---------------------------------------------------------------------------------------------
-- 6. Offer notifications (from part 1): skip ESR default offers, which are created quietly the
--    first time a diner avails a discount at a restaurant. Otherwise identical to part 1.
-- ---------------------------------------------------------------------------------------------
create or replace function public.esr_notify_on_offer()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  restaurant_name text;
  became_live boolean;
begin
  if new.is_esr_default then
    return new;
  end if;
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

commit;
