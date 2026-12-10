create table if not exists public.customers (
  id uuid primary key references public.profiles(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  location text,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customers enable row level security;

create or replace function public.is_customer_account()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.customers c
    join public.profiles p on p.id = c.id
    where c.id = auth.uid()
      and p.role in ('customer', 'diner')
  );
$$;

revoke all on function public.is_customer_account() from public;
grant execute on function public.is_customer_account() to anon, authenticated, service_role;

drop policy if exists "Customers can view own account" on public.customers;
create policy "Customers can view own account"
  on public.customers for select
  to authenticated
  using (auth.uid() = id and public.is_customer_account());

drop policy if exists "Customers can update own account" on public.customers;
create policy "Customers can update own account"
  on public.customers for update
  to authenticated
  using (auth.uid() = id and public.is_customer_account())
  with check (auth.uid() = id and public.is_customer_account());

insert into public.customers (id, email, full_name, phone, location, image_url)
select id, email, full_name, phone, location, image_url
from public.profiles
where role in ('customer', 'diner')
on conflict (id) do nothing;

drop policy if exists "Users can view own redemptions" on public.user_coupons;
create policy "Users can view own redemptions"
  on public.user_coupons for select
  using (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Users can insert own redemptions" on public.user_coupons;
create policy "Users can insert own redemptions"
  on public.user_coupons for insert
  with check (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Users manage own wishlist" on public.user_offers;
create policy "Users manage own wishlist"
  on public.user_offers for all
  using (user_id = auth.uid() and public.is_customer_account())
  with check (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Authenticated users can create reviews" on public.reviews;
create policy "Authenticated users can create reviews"
  on public.reviews for insert
  with check (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Users can update own reviews" on public.reviews;
create policy "Users can update own reviews"
  on public.reviews for update
  using (user_id = auth.uid() and public.is_customer_account())
  with check (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Users can delete own reviews" on public.reviews;
create policy "Users can delete own reviews"
  on public.reviews for delete
  using (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Authenticated users can add review images" on public.review_images;
create policy "Authenticated users can add review images"
  on public.review_images for insert
  with check (auth.uid() is not null and public.is_customer_account());

drop policy if exists "Users manage own likes" on public.review_likes;
create policy "Users manage own likes"
  on public.review_likes for all
  using (user_id = auth.uid() and public.is_customer_account())
  with check (user_id = auth.uid() and public.is_customer_account());

drop policy if exists "Users can comment on reviews" on public.review_comments;
create policy "Users can comment on reviews"
  on public.review_comments for insert
  with check (auth.uid() = user_id and public.is_customer_account());

drop policy if exists "Users can delete own comments" on public.review_comments;
create policy "Users can delete own comments"
  on public.review_comments for delete
  using (auth.uid() = user_id and public.is_customer_account());

drop policy if exists "Users can post own stories" on public.feed_stories;
create policy "Users can post own stories"
  on public.feed_stories for insert
  with check (auth.uid() = user_id and public.is_customer_account());

drop policy if exists "Users can delete own stories" on public.feed_stories;
create policy "Users can delete own stories"
  on public.feed_stories for delete
  using (auth.uid() = user_id and public.is_customer_account());

update public.restaurants r
set owner_id = p.id
from public.profiles p
where r.owner_id is null
  and p.restaurant_id = r.id
  and p.role in ('owner', 'restaurant');

update public.profiles p
set restaurant_id = r.id
from public.restaurants r
where p.restaurant_id is null
  and r.owner_id = p.id
  and p.role in ('owner', 'restaurant');

create or replace function public.sync_customer_from_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.customers
  set
    email = new.email,
    full_name = new.full_name,
    phone = new.phone,
    location = new.location,
    image_url = new.image_url,
    updated_at = now()
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists sync_customer_from_profile on public.profiles;
create trigger sync_customer_from_profile
  after update of email, full_name, phone, location, image_url on public.profiles
  for each row execute function public.sync_customer_from_profile();

create or replace function public.apply_coupon(
  p_user_id uuid,
  p_coupon_code text,
  p_offer_id uuid
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon_id uuid;
  v_today_count int;
  v_already_used bool;
begin
  if auth.uid() is null
    or p_user_id is distinct from auth.uid()
    or not public.is_customer_account() then
    return json_build_object('success', false, 'error', 'A registered customer account is required');
  end if;

  select id into v_coupon_id
  from public.coupons
  where code = p_coupon_code
    and offer_id = p_offer_id
    and active = true
  for update;

  if v_coupon_id is null then
    return json_build_object('success', false, 'error', 'Invalid coupon code');
  end if;

  select count(*) into v_today_count
  from public.user_coupons
  where user_id = p_user_id
    and used_at >= now() - interval '24 hours';

  if v_today_count >= 5 then
    return json_build_object(
      'success', false,
      'error', 'Daily redemption limit of 5 reached. Try again after 24 hours.'
    );
  end if;

  select exists(
    select 1 from public.user_coupons
    where user_id = p_user_id
      and offer_id = p_offer_id
      and used_at >= now() - interval '24 hours'
  ) into v_already_used;

  if v_already_used then
    return json_build_object(
      'success', false,
      'error', 'You already redeemed this offer. Please wait 24 hours.'
    );
  end if;

  insert into public.user_coupons (user_id, coupon_id, offer_id)
  values (p_user_id, v_coupon_id, p_offer_id);

  return json_build_object('success', true, 'message', 'Coupon redeemed successfully!');
end;
$$;
