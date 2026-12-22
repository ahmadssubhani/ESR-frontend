alter table public.restaurants
  add column if not exists fsq_place_id text;

create unique index if not exists restaurants_fsq_place_id_uidx
  on public.restaurants (fsq_place_id);

insert into storage.buckets (id, name, public)
values ('review-images', 'review-images', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "ESR public read review-images" on storage.objects;
create policy "ESR public read review-images"
  on storage.objects for select
  using (bucket_id = 'review-images');

drop policy if exists "ESR auth upload review-images" on storage.objects;
drop policy if exists "ESR auth upload own review-images" on storage.objects;
create policy "ESR auth upload own review-images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'review-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ESR auth update own review-images" on storage.objects;
create policy "ESR auth update own review-images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'review-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'review-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ESR auth delete own review-images" on storage.objects;
create policy "ESR auth delete own review-images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'review-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

notify pgrst, 'reload schema';
