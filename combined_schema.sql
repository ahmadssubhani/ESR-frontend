-- ============================================================================
-- ESR Platform â€” Complete Supabase Schema (fresh project)
-- ============================================================================
-- How to use:
-- 1. Create a new Supabase project
-- 2. Open SQL Editor â†’ New query
-- 3. Paste this entire file and Run
-- 4. Auth â†’ Providers: enable Email (+ Google if needed)
-- 5. Copy Project URL + anon key into your .env.local
-- 6. After you sign up once, promote yourself to admin with the
--    snippet at the bottom of this file
-- ============================================================================

create extension if not exists "pgcrypto";

-- =============================================
-- PROFILES (extends auth.users)
-- =============================================
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  gender text,
  location text,
  image_url text,
  registration_code text,
  role text not null default 'customer' check (role in ('customer', 'diner', 'owner', 'restaurant')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_email_idx on profiles (email);
create index if not exists profiles_role_idx on profiles (role);

-- CUSTOMER ACCOUNTS
-- Passwords remain in Supabase Auth; this table stores customer membership and profile data.
create table if not exists customers (
  id uuid primary key references profiles(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  gender text,
  location text,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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

-- =============================================
-- CATEGORIES
-- =============================================
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- =============================================
-- RESTAURANTS
-- =============================================
create table if not exists restaurants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references profiles(id) on delete set null,
  name text not null,
  description text,
  address text,
  city text,
  country text default 'PK',
  zip_code text,
  phone_number text,
  email text,
  website text,
  opening_hours text,
  price_level text check (price_level in ('LOW', 'MEDIUM', 'HIGH')) default 'MEDIUM',
  category_id uuid references categories(id) on delete set null,
  restaurant_type text check (restaurant_type in (
    'DINE IN ONLY',
    'DINE IN & TAKE AWAY',
    'DINE IN & DELIVERY',
    'TAKE AWAY ONLY',
    'TAKE AWAY & DELIVERY',
    'DELIVERY ONLY',
    'DINE IN & TAKE AWAY & DELIVERY'
  )) default 'DINE IN & TAKE AWAY & DELIVERY',
  lat double precision,
  lng double precision,
  google_place_id text unique,
  source text not null default 'manual',
  image_url text,
  logo_url text,
  cover_url text,
  tags text[] default '{}',
  is_featured boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists restaurants_owner_id_idx on restaurants (owner_id);
create index if not exists restaurants_category_id_idx on restaurants (category_id);
create index if not exists restaurants_is_active_idx on restaurants (is_active);
create index if not exists restaurants_lat_lng_idx on restaurants (lat, lng);
create unique index if not exists restaurants_google_place_id_uidx
  on restaurants (google_place_id)
  where google_place_id is not null;

-- =============================================
-- RESTAURANT MENU IMAGES
-- =============================================
create table if not exists restaurant_menu_images (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  image_url text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists restaurant_menu_images_restaurant_id_idx
  on restaurant_menu_images (restaurant_id);

-- =============================================
-- OFFERS
-- =============================================
create table if not exists offers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  name text not null,
  description text default '',
  original_price numeric(10,2) not null default 0,
  discounted_price numeric(10,2) not null default 0,
  image_url text,
  valid_from timestamptz not null,
  valid_till timestamptz not null,
  approval_status boolean not null default false,
  is_bumper boolean not null default false,
  is_redeemable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists offers_restaurant_id_idx on offers (restaurant_id);
create index if not exists offers_approval_status_idx on offers (approval_status);
create index if not exists offers_valid_till_idx on offers (valid_till);

-- =============================================
-- COUPONS
-- =============================================
create table if not exists coupons (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references offers(id) on delete cascade,
  code text not null unique,
  valid_from timestamptz,
  valid_till timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists coupons_offer_id_idx on coupons (offer_id);
create index if not exists coupons_active_idx on coupons (active);

-- Auto-generate ESR- plus 5 unique digits when coupon code is blank
create or replace function generate_coupon_code()
returns trigger
language plpgsql
as $$
declare
  new_code text;
  attempts int := 0;
begin
  if new.code is not null and btrim(new.code) <> '' then
    return new;
  end if;

  loop
    new_code := 'ESR-' || lpad((floor(random() * 90000 + 10000))::int::text, 5, '0');
    exit when not exists (select 1 from coupons where code = new_code);
    attempts := attempts + 1;
    if attempts > 100 then
      raise exception 'Could not generate unique coupon code';
    end if;
  end loop;

  new.code := new_code;
  return new;
end;
$$;

drop trigger if exists set_coupon_code on coupons;
create trigger set_coupon_code
before insert on coupons
for each row
execute function generate_coupon_code();

-- =============================================
-- USER COUPONS (redemption records)
-- =============================================
create table if not exists user_coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  coupon_id uuid not null references coupons(id),
  offer_id uuid not null references offers(id),
  used_at timestamptz not null default now()
);

create index if not exists user_coupons_user_id_idx on user_coupons (user_id);
create index if not exists user_coupons_offer_id_idx on user_coupons (offer_id);
create index if not exists user_coupons_used_at_idx on user_coupons (used_at);

-- Read-only alias for clients that query claimed_vouchers
drop view if exists public.claimed_vouchers;

create view public.claimed_vouchers
with (security_invoker = true)
as
select
  uc.id,
  uc.user_id,
  uc.coupon_id,
  uc.offer_id,
  uc.used_at,
  uc.used_at as claimed_at,
  uc.used_at as created_at,
  uc.used_at as updated_at,
  c.code as voucher_code
from public.user_coupons uc
left join public.coupons c on c.id = uc.coupon_id;

grant select on public.claimed_vouchers to anon, authenticated, service_role;

-- =============================================
-- USER OFFERS (wishlist / favourites)
-- =============================================
create table if not exists user_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  offer_id uuid not null references offers(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, offer_id)
);

create index if not exists user_offers_user_id_idx on user_offers (user_id);

-- =============================================
-- REVIEWS
-- =============================================
create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  offer_id uuid references offers(id) on delete set null,
  comment text,
  rating_taste int check (rating_taste between 1 and 5),
  rating_ambiance int check (rating_ambiance between 1 and 5),
  rating_quality int check (rating_quality between 1 and 5),
  rating_money_value int check (rating_money_value between 1 and 5),
  rating_overall numeric(3,1),
  tags text[] default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reviews_restaurant_id_idx on reviews (restaurant_id);
create index if not exists reviews_user_id_idx on reviews (user_id);
create index if not exists reviews_is_active_idx on reviews (is_active);

-- =============================================
-- REVIEW IMAGES
-- =============================================
create table if not exists review_images (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references reviews(id) on delete cascade,
  image_url text not null,
  created_at timestamptz not null default now()
);

create index if not exists review_images_review_id_idx on review_images (review_id);

-- =============================================
-- REVIEW LIKES
-- =============================================
create table if not exists review_likes (
  user_id uuid not null references profiles(id) on delete cascade,
  review_id uuid not null references reviews(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, review_id)
);

-- =============================================
-- REVIEW COMMENTS
-- =============================================
create table if not exists review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references reviews(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists review_comments_review_id_idx on review_comments (review_id, created_at);

-- =============================================
-- FEED STORIES / REELS
-- =============================================
create table if not exists feed_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  media_url text,
  media_type text not null check (media_type in ('image', 'video', 'embed')),
  caption text,
  source text not null default 'esr' check (source in ('esr', 'instagram', 'facebook')),
  external_url text,
  embed_url text,
  restaurant_id uuid references restaurants(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists feed_stories_expires_at_idx on feed_stories (expires_at desc);
create index if not exists feed_stories_user_id_idx on feed_stories (user_id, created_at desc);

-- =============================================
-- ADMIN ADS
-- =============================================
create table if not exists admin_ads (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text check (category in ('S', 'G', 'D')) default 'S',
  expiry timestamptz,
  deeplink text,
  image_url text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================
-- APPLICATION VERSIONS
-- =============================================
create table if not exists application_versions (
  id uuid primary key default gen_random_uuid(),
  version numeric not null,
  is_update_version boolean not null default true,
  link_to_latest_version text,
  created_at timestamptz not null default now()
);

-- =============================================
-- updated_at helper
-- =============================================
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on profiles;
create trigger profiles_set_updated_at
before update on profiles
for each row execute function set_updated_at();

drop trigger if exists restaurants_set_updated_at on restaurants;
create trigger restaurants_set_updated_at
before update on restaurants
for each row execute function set_updated_at();

drop trigger if exists offers_set_updated_at on offers;
create trigger offers_set_updated_at
before update on offers
for each row execute function set_updated_at();

drop trigger if exists reviews_set_updated_at on reviews;
create trigger reviews_set_updated_at
before update on reviews
for each row execute function set_updated_at();

drop trigger if exists admin_ads_set_updated_at on admin_ads;
create trigger admin_ads_set_updated_at
before update on admin_ads
for each row execute function set_updated_at();

-- =============================================
-- PROFILE AUTO-CREATE on signup / OAuth
-- =============================================
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone, gender, image_url)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      split_part(new.email, '@', 1)
    ),
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'gender',
    coalesce(
      new.raw_user_meta_data->>'avatar_url',
      new.raw_user_meta_data->>'picture'
    )
  )
  on conflict (id) do update
    set
      email = excluded.email,
      full_name = coalesce(public.profiles.full_name, excluded.full_name),
      image_url = coalesce(public.profiles.image_url, excluded.image_url),
      updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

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
    gender = new.gender,
    location = new.location,
    image_url = new.image_url,
    updated_at = now()
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists sync_customer_from_profile on public.profiles;
create trigger sync_customer_from_profile
  after update of email, full_name, phone, gender, location, image_url on public.profiles
  for each row execute function public.sync_customer_from_profile();

-- =============================================
-- ATOMIC COUPON REDEMPTION
-- =============================================
create or replace function apply_coupon(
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
  from coupons
  where code = p_coupon_code
    and offer_id = p_offer_id
    and active = true
  for update;

  if v_coupon_id is null then
    return json_build_object('success', false, 'error', 'Invalid coupon code');
  end if;

  select count(*) into v_today_count
  from user_coupons
  where user_id = p_user_id
    and used_at >= now() - interval '24 hours';

  if v_today_count >= 5 then
    return json_build_object(
      'success', false,
      'error', 'Daily redemption limit of 5 reached. Try again after 24 hours.'
    );
  end if;

  select exists(
    select 1 from user_coupons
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

  insert into user_coupons (user_id, coupon_id, offer_id)
  values (p_user_id, v_coupon_id, p_offer_id);

  return json_build_object('success', true, 'message', 'Coupon redeemed successfully!');
end;
$$;

-- =============================================
-- ROW LEVEL SECURITY
-- =============================================
alter table profiles enable row level security;
alter table customers enable row level security;
alter table restaurants enable row level security;
alter table offers enable row level security;
alter table coupons enable row level security;
alter table user_coupons enable row level security;
alter table user_offers enable row level security;
alter table reviews enable row level security;
alter table review_images enable row level security;
alter table review_likes enable row level security;
alter table review_comments enable row level security;
alter table feed_stories enable row level security;
alter table admin_ads enable row level security;
alter table application_versions enable row level security;
alter table categories enable row level security;
alter table restaurant_menu_images enable row level security;

-- Drop existing policies so this script is re-runnable on a fresh/partial DB
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'profiles', 'customers', 'categories', 'restaurants', 'restaurant_menu_images',
        'offers', 'coupons', 'user_coupons', 'user_offers',
        'reviews', 'review_images', 'review_likes', 'review_comments', 'feed_stories',
        'admin_ads', 'application_versions'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- Helper: admin check without re-entering profiles RLS (avoids infinite recursion)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- PROFILES
create policy "Users can view own profile"
  on profiles for select
  using (auth.uid() = id);

create policy "Authenticated users can view community profiles"
  on profiles for select
  to authenticated
  using (true);

create policy "Users can insert own profile"
  on profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Admins can view all profiles"
  on profiles for select
  using (public.is_admin());

create policy "Admins can update all profiles"
  on profiles for update
  using (public.is_admin());

-- CUSTOMERS
create policy "Customers can view own account"
  on customers for select
  to authenticated
  using (auth.uid() = id and public.is_customer_account());

create policy "Customers can update own account"
  on customers for update
  to authenticated
  using (auth.uid() = id and public.is_customer_account())
  with check (auth.uid() = id and public.is_customer_account());

-- CATEGORIES
create policy "Anyone can view categories"
  on categories for select
  using (true);

create policy "Admins can manage categories"
  on categories for all
  using (public.is_admin())
  with check (public.is_admin());

-- RESTAURANTS
create policy "Anyone can view active restaurants"
  on restaurants for select
  using (is_active = true);

create policy "Owners can manage own restaurant"
  on restaurants for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "Admins can manage all restaurants"
  on restaurants for all
  using (public.is_admin())
  with check (public.is_admin());

-- RESTAURANT MENU IMAGES
create policy "Anyone can view menu images"
  on restaurant_menu_images for select
  using (true);

create policy "Owners can manage menu images"
  on restaurant_menu_images for all
  using (
    exists (
      select 1 from restaurants r
      where r.id = restaurant_id and r.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from restaurants r
      where r.id = restaurant_id and r.owner_id = auth.uid()
    )
  );

create policy "Admins can manage menu images"
  on restaurant_menu_images for all
  using (public.is_admin())
  with check (public.is_admin());

-- OFFERS
create policy "Anyone can view approved offers"
  on offers for select
  using (approval_status = true);

create policy "Owners can manage own offers"
  on offers for all
  using (
    exists (
      select 1 from restaurants r
      where r.id = restaurant_id and r.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from restaurants r
      where r.id = restaurant_id and r.owner_id = auth.uid()
    )
  );

create policy "Admins can manage all offers"
  on offers for all
  using (public.is_admin())
  with check (public.is_admin());

-- COUPONS
create policy "Authenticated users can view active coupons"
  on coupons for select
  using (active = true and auth.uid() is not null);

create policy "Owners can view own coupons"
  on coupons for select
  using (
    exists (
      select 1
      from offers o
      join restaurants r on r.id = o.restaurant_id
      where o.id = offer_id and r.owner_id = auth.uid()
    )
  );

create policy "Admins can manage all coupons"
  on coupons for all
  using (
    public.is_admin()
  )
  with check (
    public.is_admin()
  );

-- USER COUPONS
create policy "Users can view own redemptions"
  on user_coupons for select
  using (user_id = auth.uid() and public.is_customer_account());

create policy "Users can insert own redemptions"
  on user_coupons for insert
  with check (user_id = auth.uid() and public.is_customer_account());

create policy "Owners can view redemptions on their offers"
  on user_coupons for select
  using (
    exists (
      select 1
      from offers o
      join restaurants r on r.id = o.restaurant_id
      where o.id = offer_id and r.owner_id = auth.uid()
    )
  );

create policy "Admins can view all redemptions"
  on user_coupons for select
  using (
    public.is_admin()
  );

-- USER OFFERS (wishlist)
create policy "Users manage own wishlist"
  on user_offers for all
  using (user_id = auth.uid() and public.is_customer_account())
  with check (user_id = auth.uid() and public.is_customer_account());

-- REVIEWS
create policy "Anyone can view active reviews"
  on reviews for select
  using (is_active = true);

create policy "Authenticated users can create reviews"
  on reviews for insert
  with check (user_id = auth.uid() and public.is_customer_account());

create policy "Users can update own reviews"
  on reviews for update
  using (user_id = auth.uid() and public.is_customer_account())
  with check (user_id = auth.uid() and public.is_customer_account());

create policy "Users can delete own reviews"
  on reviews for delete
  using (user_id = auth.uid() and public.is_customer_account());

create policy "Admins can manage all reviews"
  on reviews for all
  using (
    public.is_admin()
  )
  with check (
    public.is_admin()
  );

-- REVIEW IMAGES
create policy "Anyone can view review images"
  on review_images for select
  using (true);

create policy "Authenticated users can add review images"
  on review_images for insert
  with check (auth.uid() is not null and public.is_customer_account());

create policy "Admins can manage review images"
  on review_images for all
  using (
    public.is_admin()
  )
  with check (
    public.is_admin()
  );

-- REVIEW LIKES
create policy "Anyone can view likes"
  on review_likes for select
  using (true);

create policy "Users manage own likes"
  on review_likes for all
  using (user_id = auth.uid() and public.is_customer_account())
  with check (user_id = auth.uid() and public.is_customer_account());

-- REVIEW COMMENTS
create policy "Anyone can view review comments"
  on review_comments for select
  using (true);

create policy "Users can comment on reviews"
  on review_comments for insert
  with check (auth.uid() = user_id and public.is_customer_account());

create policy "Users can delete own comments"
  on review_comments for delete
  using (auth.uid() = user_id and public.is_customer_account());

create policy "Admins can manage review comments"
  on review_comments for all
  using (public.is_admin())
  with check (public.is_admin());

-- FEED STORIES
create policy "Anyone can view live stories"
  on feed_stories for select
  using (expires_at > now());

create policy "Users can post own stories"
  on feed_stories for insert
  with check (auth.uid() = user_id and public.is_customer_account());

create policy "Users can delete own stories"
  on feed_stories for delete
  using (auth.uid() = user_id and public.is_customer_account());

create policy "Admins can manage feed stories"
  on feed_stories for all
  using (public.is_admin())
  with check (public.is_admin());

-- ADMIN ADS
create policy "Anyone can view active ads"
  on admin_ads for select
  using (is_active = true and (expiry is null or expiry > now()));

create policy "Admins can manage ads"
  on admin_ads for all
  using (
    public.is_admin()
  )
  with check (
    public.is_admin()
  );

-- APPLICATION VERSIONS
create policy "Anyone can view app versions"
  on application_versions for select
  using (true);

create policy "Admins can manage app versions"
  on application_versions for all
  using (
    public.is_admin()
  )
  with check (
    public.is_admin()
  );

-- =============================================
-- STORAGE BUCKETS (avatars / restaurants / ads / reviews)
-- =============================================
insert into storage.buckets (id, name, public)
values
  ('restaurant-images', 'restaurant-images', true),
  ('review-images', 'review-images', true),
  ('feed-stories', 'feed-stories', true),
  ('ads', 'ads', true)
on conflict (id) do update
  set public = excluded.public;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Clean old storage policies for these buckets (re-runnable)
do $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname like 'ESR %'
  loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;
end $$;

create policy "ESR public read restaurant-images"
  on storage.objects for select
  using (bucket_id = 'restaurant-images');

create policy "ESR public read review-images"
  on storage.objects for select
  using (bucket_id = 'review-images');

create policy "ESR public read feed-stories"
  on storage.objects for select
  using (bucket_id = 'feed-stories');

create policy "ESR public read ads"
  on storage.objects for select
  using (bucket_id = 'ads');

create policy "ESR public read avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "ESR auth upload restaurant-images"
  on storage.objects for insert
  with check (bucket_id = 'restaurant-images' and auth.uid() is not null);

create policy "ESR auth upload review-images"
  on storage.objects for insert
  with check (bucket_id = 'review-images' and auth.uid() is not null);

create policy "ESR auth upload feed-stories"
  on storage.objects for insert
  with check (bucket_id = 'feed-stories' and auth.uid() is not null);

create policy "ESR auth upload ads"
  on storage.objects for insert
  with check (bucket_id = 'ads' and auth.uid() is not null);

create policy "ESR auth upload own avatars"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "ESR auth update own restaurant-images"
  on storage.objects for update
  using (bucket_id = 'restaurant-images' and auth.uid() is not null);

create policy "ESR auth update own review-images"
  on storage.objects for update
  using (bucket_id = 'review-images' and auth.uid() is not null);

create policy "ESR auth update feed-stories"
  on storage.objects for update
  using (bucket_id = 'feed-stories' and auth.uid() is not null);

create policy "ESR auth update ads"
  on storage.objects for update
  using (bucket_id = 'ads' and auth.uid() is not null);

create policy "ESR auth update own avatars"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "ESR auth delete own review-images"
  on storage.objects for delete
  using (bucket_id = 'review-images' and auth.uid() is not null);

create policy "ESR auth delete feed-stories"
  on storage.objects for delete
  using (bucket_id = 'feed-stories' and auth.uid() is not null);

create policy "ESR auth delete restaurant-images"
  on storage.objects for delete
  using (bucket_id = 'restaurant-images' and auth.uid() is not null);

create policy "ESR auth delete ads"
  on storage.objects for delete
  using (bucket_id = 'ads' and auth.uid() is not null);

create policy "ESR auth delete own avatars"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- =============================================
-- REALTIME (admin panel + website catalog sync)
-- =============================================
alter table restaurants replica identity full;
alter table offers replica identity full;
alter table coupons replica identity full;
alter table user_coupons replica identity full;
alter table admin_ads replica identity full;
alter table profiles replica identity full;
alter table reviews replica identity full;

do $$
begin
  alter publication supabase_realtime add table restaurants;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table offers;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table coupons;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table user_coupons;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table admin_ads;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table profiles;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table reviews;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table review_likes;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table review_comments;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table feed_stories;
exception when duplicate_object then null;
end $$;

-- =============================================
-- SEED DATA
-- =============================================
insert into categories (name) values
  ('Restaurant'),
  ('Cafe'),
  ('Bakery'),
  ('Pizza'),
  ('Fast Food'),
  ('Chinese'),
  ('Desi')
on conflict (name) do nothing;

insert into application_versions (version, is_update_version, link_to_latest_version)
select 1.0, true, null
where not exists (select 1 from application_versions);

-- Optional: backfill any auth users missing a profile row:
--
--   insert into profiles (id, email, full_name, image_url)
--   select
--     u.id,
--     u.email,
--     coalesce(
--       u.raw_user_meta_data->>'full_name',
--       u.raw_user_meta_data->>'name',
--       split_part(u.email, '@', 1)
--     ),
--     coalesce(
--       u.raw_user_meta_data->>'avatar_url',
--       u.raw_user_meta_data->>'picture'
--     )
--   from auth.users u
--   left join profiles p on p.id = u.id
--   where p.id is null
--   on conflict (id) do nothing;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname in ('public', 'storage')
      and (
        coalesce(qual, '') ilike '%is_admin%'
        or coalesce(with_check, '') ilike '%is_admin%'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end $$;

update public.profiles set role = 'customer' where role = 'admin';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('customer', 'diner', 'owner', 'restaurant'));
drop function if exists public.is_admin();
drop table if exists public.admin_ads;
drop table if exists public.application_versions;
-- Foodie Feed: comments, 24h stories/reels, community profile visibility, realtime.

-- Other foodies' names/avatars must be readable for a public community feed.
drop policy if exists "Authenticated users can view community profiles" on profiles;
create policy "Authenticated users can view community profiles"
  on profiles for select
  to authenticated
  using (true);

-- =============================================
-- REVIEW COMMENTS
-- =============================================
create table if not exists review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references reviews(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists review_comments_review_id_idx on review_comments (review_id, created_at);

alter table review_comments enable row level security;

drop policy if exists "Anyone can view review comments" on review_comments;
create policy "Anyone can view review comments"
  on review_comments for select
  using (true);

drop policy if exists "Users can comment on reviews" on review_comments;
create policy "Users can comment on reviews"
  on review_comments for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own comments" on review_comments;
create policy "Users can delete own comments"
  on review_comments for delete
  using (auth.uid() = user_id);

drop policy if exists "Admins can manage review comments" on review_comments;
create policy "Admins can manage review comments"
  on review_comments for all
  using (public.is_admin())
  with check (public.is_admin());

-- =============================================
-- FEED STORIES / REELS (native + Instagram/Facebook embeds)
-- =============================================
create table if not exists feed_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  media_url text,
  media_type text not null check (media_type in ('image', 'video', 'embed')),
  caption text,
  source text not null default 'esr' check (source in ('esr', 'instagram', 'facebook')),
  external_url text,
  embed_url text,
  restaurant_id uuid references restaurants(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists feed_stories_expires_at_idx on feed_stories (expires_at desc);
create index if not exists feed_stories_user_id_idx on feed_stories (user_id, created_at desc);

alter table feed_stories enable row level security;

drop policy if exists "Anyone can view live stories" on feed_stories;
create policy "Anyone can view live stories"
  on feed_stories for select
  using (expires_at > now());

drop policy if exists "Users can post own stories" on feed_stories;
create policy "Users can post own stories"
  on feed_stories for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own stories" on feed_stories;
create policy "Users can delete own stories"
  on feed_stories for delete
  using (auth.uid() = user_id);

drop policy if exists "Admins can manage feed stories" on feed_stories;
create policy "Admins can manage feed stories"
  on feed_stories for all
  using (public.is_admin())
  with check (public.is_admin());

-- =============================================
-- STORAGE
-- =============================================
insert into storage.buckets (id, name, public)
values ('feed-stories', 'feed-stories', true)
on conflict (id) do update
  set public = excluded.public;

drop policy if exists "ESR public read feed-stories" on storage.objects;
create policy "ESR public read feed-stories"
  on storage.objects for select
  using (bucket_id = 'feed-stories');

drop policy if exists "ESR auth upload feed-stories" on storage.objects;
create policy "ESR auth upload feed-stories"
  on storage.objects for insert
  with check (bucket_id = 'feed-stories' and auth.uid() is not null);

drop policy if exists "ESR auth update feed-stories" on storage.objects;
create policy "ESR auth update feed-stories"
  on storage.objects for update
  using (bucket_id = 'feed-stories' and auth.uid() is not null);

drop policy if exists "ESR auth delete feed-stories" on storage.objects;
create policy "ESR auth delete feed-stories"
  on storage.objects for delete
  using (bucket_id = 'feed-stories' and auth.uid() is not null);

-- =============================================
-- REALTIME
-- =============================================
alter table reviews replica identity full;
alter table review_likes replica identity full;
alter table review_comments replica identity full;
alter table feed_stories replica identity full;

do $$
begin
  alter publication supabase_realtime add table reviews;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table review_likes;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table review_comments;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table feed_stories;
exception
  when duplicate_object then null;
end $$;
alter table public.profiles
  add column if not exists restaurant_id uuid references public.restaurants(id) on delete set null,
  add column if not exists status text not null default 'active'
  constraint profiles_status_check check (status in ('active', 'suspended'));

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'diner', 'owner', 'restaurant', 'admin'));

alter table public.restaurants
  add column if not exists area text,
  add column if not exists category_names text[] not null default '{}',
  add column if not exists average_spend numeric(10,2),
  add column if not exists amenities text[] not null default '{}';

alter table public.offers
  add column if not exists status text not null default 'active'
    constraint offers_workspace_status_check check (status in ('active', 'paused'));

create table if not exists public.restaurant_users (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  description text,
  price numeric(10,2) not null check (price >= 0),
  category text,
  photo_url text,
  available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.restaurant_images (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  image_url text not null,
  storage_path text,
  cover boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.review_responses (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique references public.reviews(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  responder_id uuid references public.profiles(id) on delete set null,
  response text not null check (char_length(trim(response)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.offers
  add column if not exists discount_percent numeric(5,2),
  add column if not exists minimum_bill numeric(10,2) default 0,
  add column if not exists maximum_saving numeric(10,2);

alter table public.user_coupons
  add column if not exists voucher_code text,
  add column if not exists status text not null default 'issued' check (status in ('issued', 'verified', 'expired')),
  add column if not exists bill_amount numeric(10,2),
  add column if not exists saving_amount numeric(10,2),
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references public.profiles(id);

create unique index if not exists user_coupons_voucher_code_key
  on public.user_coupons(voucher_code);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_restaurant_for(target_restaurant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'restaurant'
      and status = 'active'
      and restaurant_id = target_restaurant_id
  );
$$;

create or replace function public.protect_profile_workspace_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() = old.id and not public.is_admin()
    and (new.role is distinct from old.role
      or new.restaurant_id is distinct from old.restaurant_id
      or new.status is distinct from old.status) then
    raise exception 'Profile role, restaurant assignment, and status are managed by ESR administrators';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_workspace_fields on public.profiles;
create trigger protect_profile_workspace_fields
before update on public.profiles
for each row execute function public.protect_profile_workspace_fields();

alter table public.restaurant_users enable row level security;
alter table public.menu_items enable row level security;
alter table public.restaurant_images enable row level security;
alter table public.review_responses enable row level security;

create policy restaurant_users_admin on public.restaurant_users for all using (public.is_admin()) with check (public.is_admin());
create policy restaurant_users_own on public.restaurant_users for select using (profile_id = auth.uid());

create policy menu_items_public_read on public.menu_items for select using (available = true);
create policy menu_items_restaurant_write on public.menu_items for all
  using (public.is_admin() or public.is_restaurant_for(restaurant_id))
  with check (public.is_admin() or public.is_restaurant_for(restaurant_id));

create policy restaurant_images_public_read on public.restaurant_images for select using (true);
create policy restaurant_images_restaurant_write on public.restaurant_images for all
  using (public.is_admin() or public.is_restaurant_for(restaurant_id))
  with check (public.is_admin() or public.is_restaurant_for(restaurant_id));

create policy review_responses_public_read on public.review_responses for select using (true);
create policy review_responses_restaurant_write on public.review_responses for all
  using (public.is_admin() or public.is_restaurant_for(restaurant_id))
  with check (public.is_admin() or public.is_restaurant_for(restaurant_id));

drop policy if exists restaurants_restaurant_profile on public.restaurants;
create policy restaurants_restaurant_profile on public.restaurants for all
  using (public.is_restaurant_for(id))
  with check (public.is_restaurant_for(id));

drop policy if exists offers_restaurant_profile on public.offers;
create policy offers_restaurant_profile on public.offers for all
  using (public.is_restaurant_for(restaurant_id))
  with check (public.is_restaurant_for(restaurant_id));

drop policy if exists coupons_restaurant_profile on public.coupons;
create policy coupons_restaurant_profile on public.coupons for select using (
  exists (select 1 from public.offers o where o.id = offer_id and public.is_restaurant_for(o.restaurant_id))
);

drop policy if exists user_coupons_restaurant_profile_read on public.user_coupons;
create policy user_coupons_restaurant_profile_read on public.user_coupons for select using (
  exists (select 1 from public.offers o where o.id = offer_id and public.is_restaurant_for(o.restaurant_id))
);
drop policy if exists user_coupons_restaurant_profile_update on public.user_coupons;

drop policy if exists reviews_restaurant_profile_read on public.reviews;
create policy reviews_restaurant_profile_read on public.reviews for select using (
  public.is_admin() or public.is_restaurant_for(restaurant_id)
);
drop policy if exists reviews_restaurant_profile_update on public.reviews;

insert into storage.buckets (id, name, public)
values ('restaurant-images', 'restaurant-images', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists restaurant_images_public_read on storage.objects;
create policy restaurant_images_public_read on storage.objects for select using (bucket_id = 'restaurant-images');
drop policy if exists restaurant_images_workspace_insert on storage.objects;
create policy restaurant_images_workspace_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'restaurant-images'
    and (
      public.is_admin()
      or public.is_restaurant_for(((storage.foldername(name))[1])::uuid)
    )
  );
drop policy if exists restaurant_images_workspace_update on storage.objects;
create policy restaurant_images_workspace_update on storage.objects for update to authenticated
  using (
    bucket_id = 'restaurant-images'
    and (public.is_admin() or public.is_restaurant_for(((storage.foldername(name))[1])::uuid))
  )
  with check (
    bucket_id = 'restaurant-images'
    and (public.is_admin() or public.is_restaurant_for(((storage.foldername(name))[1])::uuid))
  );
drop policy if exists restaurant_images_workspace_delete on storage.objects;
create policy restaurant_images_workspace_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'restaurant-images'
    and (public.is_admin() or public.is_restaurant_for(((storage.foldername(name))[1])::uuid))
  );
update public.profiles
set role = 'customer'
where role = 'admin';

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'diner', 'owner', 'restaurant'));

create or replace function public.protect_profile_workspace_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() = old.id
    and (new.role is distinct from old.role
      or new.restaurant_id is distinct from old.restaurant_id
      or new.status is distinct from old.status) then
    raise exception 'Profile role, restaurant assignment, and status cannot be changed by the account owner';
  end if;
  return new;
end;
$$;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname in ('public', 'storage')
      and (
        coalesce(qual, '') ilike '%is_admin%'
        or coalesce(with_check, '') ilike '%is_admin%'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end $$;

drop function if exists public.is_admin();
drop table if exists public.admin_ads;
drop table if exists public.application_versions;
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
alter table public.profiles
  add column if not exists gender text;

alter table public.customers
  add column if not exists gender text;

update public.customers c
set gender = p.gender
from public.profiles p
where p.id = c.id
  and c.gender is null
  and p.gender is not null;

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
    gender = new.gender,
    location = new.location,
    image_url = new.image_url,
    updated_at = now()
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists sync_customer_from_profile on public.profiles;
create trigger sync_customer_from_profile
  after update of email, full_name, phone, gender, location, image_url on public.profiles
  for each row execute function public.sync_customer_from_profile();

notify pgrst, 'reload schema';
create extension if not exists "pgcrypto";

alter table public.restaurants
  add column if not exists area text not null default '',
  add column if not exists category text,
  add column if not exists cuisine text,
  add column if not exists highlights text,
  add column if not exists sentiment text,
  add column if not exists list_tier text not null default 'standard',
  add column if not exists rating numeric(2,1),
  add column if not exists rating_count int,
  add column if not exists phone text,
  add column if not exists google_maps_url text,
  add column if not exists photos jsonb not null default '[]'::jsonb,
  add column if not exists enriched_at timestamptz;

alter table public.restaurants drop constraint if exists restaurants_sentiment_check;
alter table public.restaurants
  add constraint restaurants_sentiment_check
  check (sentiment is null or sentiment in ('positive', 'mixed', 'negative', 'neutral'));

alter table public.restaurants drop constraint if exists restaurants_list_tier_check;
alter table public.restaurants
  add constraint restaurants_list_tier_check
  check (list_tier in ('featured', 'standard'));

create index if not exists restaurants_tier_idx on public.restaurants (list_tier);
create index if not exists restaurants_city_idx on public.restaurants (city);
create unique index if not exists restaurants_name_city_area_uidx
  on public.restaurants (name, city, area);

-- Keep public read access consistent
alter table public.restaurants enable row level security;
drop policy if exists "public read" on public.restaurants;
create policy "public read" on public.restaurants for select using (true);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ESR public read avatars" on storage.objects;
create policy "ESR public read avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "ESR auth upload own avatars" on storage.objects;
create policy "ESR auth upload own avatars"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ESR auth update own avatars" on storage.objects;
create policy "ESR auth update own avatars"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ESR auth delete own avatars" on storage.objects;
create policy "ESR auth delete own avatars"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create table if not exists public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  push_token text not null,
  platform text not null default 'unknown',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, push_token)
);

create index if not exists user_devices_user_id_idx on public.user_devices (user_id);

alter table public.user_devices enable row level security;

create policy "Users manage own devices"
  on public.user_devices for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
