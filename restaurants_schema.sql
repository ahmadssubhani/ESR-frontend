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
