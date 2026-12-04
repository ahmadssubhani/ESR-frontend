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
