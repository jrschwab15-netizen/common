create table public.municipal_demographics (
  municipality_id uuid references public.municipalities on delete cascade,
  vintage smallint not null check (vintage >= 2020),
  census_geoid text not null check (census_geoid ~ '^(25|34|37)([0-9]{3}|[0-9]{5}|[0-9]{8})$'),
  population integer not null check (population >= 0),
  land_square_meters bigint not null check (land_square_meters > 0),
  population_source uuid not null references public.data_sources,
  area_source uuid not null references public.data_sources,
  crosswalk_source uuid references public.data_sources,
  primary key (municipality_id,vintage),
  unique (census_geoid,vintage)
);

alter table public.municipal_demographics enable row level security;
revoke all on public.municipal_demographics from public, anon, authenticated;
grant select on public.municipal_demographics to anon, authenticated;
create policy municipal_demographics_public_read on public.municipal_demographics
  for select to anon, authenticated using (true);

drop function public.town_activity_rankings(text);
create function public.town_activity_rankings(p_state text)
returns table (slug text, name text, reports integer, verified_fixed integer, last_reported_at timestamptz,
  population integer, land_square_meters bigint)
language sql stable security invoker set search_path = '' as $$
  select town.slug, town.name,
         count(issue.id)::integer,
         count(issue.id) filter (where issue.maintenance_status = 'verified_fixed')::integer,
         max(issue.first_reported_at), demography.population, demography.land_square_meters
  from public.municipalities town
  left join public.issues issue on issue.municipality_id = town.id
    and issue.publication_status = 'published'
  left join lateral (
    select d.population, d.land_square_meters from public.municipal_demographics d
    where d.municipality_id=town.id order by d.vintage desc limit 1
  ) demography on true
  where town.state_code = p_state
  group by town.id, demography.population, demography.land_square_meters
  order by town.slug
$$;

revoke all on function public.town_activity_rankings(text) from public;
grant execute on function public.town_activity_rankings(text) to anon, authenticated;
