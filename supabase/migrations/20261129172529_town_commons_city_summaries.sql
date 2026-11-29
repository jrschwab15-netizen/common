create function public.town_commons_city_summaries()
returns table (
  slug text, name text, point jsonb, reports integer, verified_fixed integer
)
language sql stable security invoker set search_path = '' as $$
  select town.slug, town.name,
         extensions.st_asgeojson(extensions.st_pointonsurface(town.boundary))::jsonb,
         totals.reports, totals.verified_fixed
  from (
    select municipality_id, count(*)::integer as reports,
           count(*) filter (where maintenance_status = 'verified_fixed')::integer as verified_fixed
    from public.issues
    where publication_status = 'published' and municipality_id is not null
    group by municipality_id
  ) totals
  join public.municipalities town on town.id = totals.municipality_id
  order by town.name, town.slug
$$;

revoke all on function public.town_commons_city_summaries() from public;
grant execute on function public.town_commons_city_summaries() to anon, authenticated;
