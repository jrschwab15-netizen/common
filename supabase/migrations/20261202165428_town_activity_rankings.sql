create function public.town_activity_rankings(p_state text)
returns table (slug text, name text, reports integer, verified_fixed integer, last_reported_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select town.slug, town.name,
         count(issue.id)::integer,
         count(issue.id) filter (where issue.maintenance_status = 'verified_fixed')::integer,
         max(issue.first_reported_at)
  from public.municipalities town
  left join public.issues issue on issue.municipality_id = town.id
    and issue.publication_status = 'published'
  where town.state_code = p_state
  group by town.id
  order by town.slug
$$;

revoke all on function public.town_activity_rankings(text) from public;
grant execute on function public.town_activity_rankings(text) to anon, authenticated;
