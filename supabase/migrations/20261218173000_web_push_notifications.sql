create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx
  on public.push_subscriptions(user_id);

create table if not exists public.restaurant_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, restaurant_id)
);

create index if not exists restaurant_follows_restaurant_id_idx
  on public.restaurant_follows(restaurant_id);

create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  offers_enabled boolean not null default true
);

alter table public.offers
  add column if not exists notified_at timestamptz,
  add column if not exists ending_soon_notified_at timestamptz;

alter table public.push_subscriptions enable row level security;
alter table public.restaurant_follows enable row level security;
alter table public.notification_settings enable row level security;

drop policy if exists push_subscriptions_owner_access on public.push_subscriptions;
create policy push_subscriptions_owner_access
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists restaurant_follows_owner_access on public.restaurant_follows;
create policy restaurant_follows_owner_access
  on public.restaurant_follows for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists notification_settings_owner_access on public.notification_settings;
create policy notification_settings_owner_access
  on public.notification_settings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
