-- Undo for 20261223120000_discounts_part4.sql. Run in the Supabase SQL editor.
-- Removes what part 4 added and restores part 1's offer notifications.
--
-- Data note: removing the columns drops the restaurant_id / review_id links on claims and the
-- is_esr_default flag on offers. The claims, reviews and offers themselves stay. ESR default
-- offers created after part 4 stay as ordinary approved offers named "ESR discount"; pause them
-- in the admin panel if needed.
-- The global unique index on voucher_code is recreated only if no two claims share a code
-- (short codes can repeat after part 4); otherwise a plain index is created and a notice says so.

begin;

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

drop trigger if exists esr_reviews_daily_limit on public.reviews;
drop function if exists public.esr_reviews_daily_limit();
drop trigger if exists esr_user_coupons_rules on public.user_coupons;
drop function if exists public.esr_user_coupons_rules();
drop function if exists public.esr_claim_cooldown_hours();

do $$
begin
  if exists (select voucher_code from public.user_coupons where voucher_code is not null
             group by voucher_code having count(*) > 1) then
    raise notice 'Duplicate voucher codes exist; creating a non-unique index instead.';
    create index if not exists user_coupons_voucher_code_key on public.user_coupons (voucher_code);
  else
    create unique index if not exists user_coupons_voucher_code_key on public.user_coupons (voucher_code);
  end if;
end $$;

drop index if exists public.user_coupons_restaurant_code_idx;
drop index if exists public.user_coupons_user_restaurant_used_idx;
drop index if exists public.user_coupons_review_id_key;
alter table public.user_coupons drop column if exists review_id;
alter table public.user_coupons drop column if exists restaurant_id;

drop index if exists public.offers_one_esr_default_per_restaurant;
alter table public.offers drop column if exists is_esr_default;

drop table if exists public.esr_settings;

commit;
