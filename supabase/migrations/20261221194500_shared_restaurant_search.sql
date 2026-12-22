create extension if not exists pg_trgm;

create index if not exists restaurants_name_trgm_idx
  on public.restaurants using gin (name gin_trgm_ops);

create or replace function public.search_restaurants_ranked(
  p_query text,
  p_city text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_m double precision default null,
  p_limit integer default 2000
)
returns table (restaurant_id text, match_rank integer, distance_m double precision)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with input as (
    select lower(regexp_replace(btrim(coalesce(p_query, '')), '\s+', ' ', 'g')) as query_text
  ), terms as (
    select regexp_split_to_table(query_text, ' ') as term from input
  ), candidates as (
    select
      r.id::text as restaurant_id,
      r.name,
      lower(concat_ws(' ', r.name, to_jsonb(r)->>'cuisine', r.area, r.category_names::text, to_jsonb(r)->>'category', to_jsonb(r)->>'tags', to_jsonb(r)->>'address', to_jsonb(r)->>'city')) as searchable,
      case when p_lat is not null and p_lng is not null and r.lat is not null and r.lng is not null then
        6371000 * 2 * asin(sqrt(
          power(sin(radians(r.lat - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(r.lat)) * power(sin(radians(r.lng - p_lng) / 2), 2)
        ))
      else null end as distance_m,
      (p_lat is not null and p_lng is not null and r.lat is not null and r.lng is not null and
        6371000 * 2 * asin(sqrt(
          power(sin(radians(r.lat - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(r.lat)) * power(sin(radians(r.lng - p_lng) / 2), 2)
        )) <= p_radius_m) as in_radius
    from public.restaurants r
    where r.is_active = true
      and (p_city is null or lower(coalesce(r.city, '')) = lower(p_city))
  ), matched as (
    select c.* from candidates c
    where (p_lat is null or p_lng is null or p_radius_m is null or c.in_radius)
      and (select count(*) from terms) > 0
      and not exists (
        select 1 from terms t
        where not (
          (length(t.term) = 1 and exists (
            select 1 from unnest(string_to_array(regexp_replace(lower(c.name), '[^[:alnum:]]+', ' ', 'g'), ' ')) as name_word
            where left(name_word, 1) = t.term
          )) or
          (length(t.term) > 1 and (strpos(c.searchable, t.term) > 0 or
            (length(t.term) >= 3 and c.name % t.term)))
        )
      )
  )
  select
    m.restaurant_id,
    case
      when left(lower(m.name), length((select query_text from input))) = (select query_text from input) then 0
      when exists (
        select 1 from unnest(string_to_array(regexp_replace(lower(m.name), '[^[:alnum:]]+', ' ', 'g'), ' ')) as name_word
        where left(name_word, length((select query_text from input))) = (select query_text from input)
      ) then 1
      when strpos(lower(m.name), (select query_text from input)) > 0 then 2
      else 3
    end as match_rank,
    m.distance_m
  from matched m
  order by match_rank, m.distance_m nulls last, lower(m.name), m.restaurant_id
  limit greatest(1, least(coalesce(p_limit, 2000), 10000));
$$;

grant execute on function public.search_restaurants_ranked(text, text, double precision, double precision, double precision, integer) to service_role;

notify pgrst, 'reload schema';
