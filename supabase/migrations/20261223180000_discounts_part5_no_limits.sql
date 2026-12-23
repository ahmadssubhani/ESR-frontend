-- ESR discounts, part 5: no limits on coupons.
--
-- Removes the waiting time added in part 4: a diner can now get as many coupons (and write as many
-- reviews) at a restaurant as they like. Each coupon still needs its own review, and the
-- restaurant team still verifies each code at the till.
--
-- Safe to run before or after deploying the code that goes with it:
--   * the site deployed today keeps working (it still checks its own 24-hour rule first);
--   * the new code works on a database without this script, except that the old once-a-day rule
--     still refuses a second coupon at the same restaurant until this script is run.
-- Nothing is deleted except two rules. No data changes.
-- Undo: supabase/rollbacks/20261223180000_discounts_part5_no_limits.rollback.sql

begin;

-- 1. Claims: keep filling in the restaurant, stop refusing a second coupon within the waiting time.
create or replace function public.esr_user_coupons_rules()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.restaurant_id is null then
    select o.restaurant_id into new.restaurant_id from public.offers o where o.id = new.offer_id;
  end if;
  return new;
end;
$$;

-- 2. Reviews: no more one-review-per-restaurant-per-day rule.
drop trigger if exists esr_reviews_daily_limit on public.reviews;
drop function if exists public.esr_reviews_daily_limit();

commit;
