-- Create the public profile photo bucket. Existing bucket settings are preserved.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = excluded.public;

-- Public profile photos can be read by anyone.
drop policy if exists "ESR public read avatars" on storage.objects;
create policy "ESR public read avatars"
on storage.objects for select
using (bucket_id = 'avatars');

-- Signed-in users can create, replace, and remove files in their own folder.
drop policy if exists "ESR auth upload own avatars" on storage.objects;
create policy "ESR auth upload own avatars"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and auth.uid()::text = (storage.foldername(name))[1]
);

drop policy if exists "ESR auth update own avatars" on storage.objects;
create policy "ESR auth update own avatars"
on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and auth.uid()::text = (storage.foldername(name))[1]
)
with check (
  bucket_id = 'avatars'
  and auth.uid()::text = (storage.foldername(name))[1]
);

drop policy if exists "ESR auth delete own avatars" on storage.objects;
create policy "ESR auth delete own avatars"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and auth.uid()::text = (storage.foldername(name))[1]
);
