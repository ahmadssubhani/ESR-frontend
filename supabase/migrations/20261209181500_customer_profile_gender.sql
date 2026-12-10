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
