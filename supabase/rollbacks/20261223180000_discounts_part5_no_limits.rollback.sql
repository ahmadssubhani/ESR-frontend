-- Undo ESR discounts part 5: brings back the part 4 waiting time (one coupon and one review per
-- diner per restaurant within esr_settings.claim_cooldown_hours, default 24 hours).
-- No data changes. Emergencies only.

begin;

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

commit;
