-- Read-only. Run in the Supabase SQL editor BEFORE the portal migrations and send back the results.
-- Nothing here changes data.

-- A. Is the old "remove admin" migration recorded in the migration history?
--    (If this errors with "relation does not exist", migrations were applied by hand: say so.)
select version, name
from supabase_migrations.schema_migrations
order by version;

-- B. Every row-level security policy on public tables and storage (exact names and rules).
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;

-- C. Triggers on the tables the migration touches.
select event_object_table as table_name, trigger_name, action_timing, event_manipulation, action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('offers', 'restaurants', 'profiles', 'user_coupons', 'restaurant_images',
                             'menu_items', 'reviews', 'review_responses')
order by 1, 2;

-- D. Is the admin role still allowed? (The never-run remove_admin migration would forbid it.)
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.profiles'::regclass and contype = 'c';
