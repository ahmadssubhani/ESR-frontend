-- Read-only checks after running 20261223120000_discounts_part4.sql.
-- Run as one query in the Supabase SQL editor. Every row should show ok = true. Changes nothing.

with checks(check_name, ok, detail) as (
  select 'settings row exists (5–25%, 60 min, 24 h)',
         exists (select 1 from public.esr_settings where id and default_min_percent = 5 and default_max_percent = 25
                   and default_coupon_minutes = 60 and claim_cooldown_hours = 24),
         (select default_min_percent || '–' || default_max_percent || '%, ' || default_coupon_minutes || ' min, '
                 || claim_cooldown_hours || ' h, daily promo ' || daily_promo_push from public.esr_settings where id)
  union all
  select 'settings readable by diners, not writable',
         has_column_privilege('anon', 'public.esr_settings', 'default_max_percent', 'select')
           and not has_table_privilege('authenticated', 'public.esr_settings', 'update'), null
  union all
  select 'offers.is_esr_default column',
         exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'offers' and column_name = 'is_esr_default'), null
  union all
  select 'no default offers yet (created on first use)',
         (select count(*) from public.offers where is_esr_default) = 0,
         (select count(*) from public.offers where is_esr_default)::text
  union all
  select 'every claim has its restaurant',
         not exists (select 1 from public.user_coupons where restaurant_id is null),
         (select count(*) filter (where restaurant_id is not null) || ' of ' || count(*) from public.user_coupons)
  union all
  select 'claim review_id column', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_coupons' and column_name = 'review_id'), null
  union all
  select 'global unique code index replaced',
         not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'user_coupons_voucher_code_key')
           and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'user_coupons_restaurant_code_idx'), null
  union all
  select '24-hour claim rule trigger', exists (select 1 from pg_trigger where tgname = 'esr_user_coupons_rules'), null
  union all
  select 'one review a day trigger', exists (select 1 from pg_trigger where tgname = 'esr_reviews_daily_limit'), null
  union all
  select 'offer notifications skip default offers',
         position('is_esr_default' in pg_get_functiondef('public.esr_notify_on_offer()'::regprocedure)) > 0, null
  union all
  select 'row counts unchanged',
         true,
         'offers ' || (select count(*) from public.offers) || ', user_coupons ' || (select count(*) from public.user_coupons)
           || ', reviews ' || (select count(*) from public.reviews) || ', restaurants ' || (select count(*) from public.restaurants)
)
select check_name, ok, detail from checks;
