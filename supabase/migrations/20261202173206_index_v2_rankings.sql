alter table public.municipal_public_works_finance add column comparison_scope text
  check (comparison_scope is null or (status='actual' and length(trim(comparison_scope))>0));

create function public.public_index_v2_rankings(p_state text)
returns table(slug text,town text,score numeric,place bigint,window_end date,method_version text,
  direct_score numeric,population_score numeric,spending_score numeric,open_burden numeric,
  population_peers bigint,spending_peers bigint,spending_year smallint,observed_units bigint,eligible_units bigint)
language sql stable security definer set search_path='' as $$
  with eligible as (
    select r.*,m.id as town_id,f.id as frame_id,f.scope,f.protocol,
      d.population, d.population::numeric/d.land_square_meters as density,
      (30*(r.components->>'condition')::numeric+20*(r.components->>'resolution')::numeric
        +10*(r.components->>'severity')::numeric+5*(r.components->>'recurrence')::numeric
        +10*(r.components->>'accessibility')::numeric)/75 as direct,
      ((r.window_end-89)::timestamp at time zone 'America/New_York') as starts_at,
      ((r.window_end+1)::timestamp at time zone 'America/New_York') as ends_at
    from public.public_index_condition_rankings() r join public.municipalities m on m.slug=r.slug
    join public.index_sampling_frames f on f.municipality_id=m.id and f.version=r.frame_version
    join lateral (
      select population,land_square_meters from public.municipal_demographics d
      where d.municipality_id=m.id order by vintage desc limit 1
    ) d on d.population>0
    where m.state_code=p_state and r.status='RANKED'
  ), inputs as (
    select a.*,round(1000*verified.n::numeric/a.population,8) as burden
    from eligible a
    cross join lateral (
      select count(distinct event.issue_id) as n
      from public.index_issue_events event join public.issues issue on issue.id=event.issue_id
      join public.index_sampling_units u on u.id=event.unit_id and u.frame_id=a.frame_id
      where issue.municipality_id=a.town_id and issue.publication_status='published' and issue.geo_status='eligible_verified'
        and event.kind in ('verified_open','verified_reopened') and event.occurred_at>=a.starts_at
        and event.occurred_at<a.ends_at and event.recorded_at<a.ends_at
        and (event.invalidated_at is null or event.invalidated_at>=a.ends_at)
        and exists(select from public.index_effective_observations(a.frame_id,a.starts_at,a.ends_at) o
          where o.unit_id=u.id and o.condition_clear is not null)
        and not exists(select from public.index_issue_events fixed where fixed.issue_id=event.issue_id
          and fixed.kind='verified_fixed' and fixed.occurred_at>=event.occurred_at and fixed.occurred_at<a.ends_at
          and fixed.recorded_at<a.ends_at and (fixed.invalidated_at is null or fixed.invalidated_at>=a.ends_at))
    ) verified
    where a.direct is not null
  ), components as (
    select a.*,pop.peers as pop_peers,spend.peers as finance_peers,own.fiscal_year,
      100*pop.percentile as pop_score,
      greatest(0,least(100,50+2*(a.direct-greatest(0,least(100,spend.middle+20*(spend.percentile-0.5)))))) as resource_score
    from inputs a
    cross join lateral (
      select count(*) as peers,
        (count(*) filter(where p.burden>a.burden)+0.5*count(*) filter(where p.burden=a.burden))/nullif(count(*),0) as percentile
      from inputs p where p.town_id<>a.town_id and p.scope=a.scope and p.protocol=a.protocol
        and p.population between a.population*0.5 and a.population*2.0
        and p.density between a.density*0.5 and a.density*2.0
    ) pop
    join lateral (
      select f.fiscal_year,f.comparison_scope,f.spending_dollars/a.population as per_resident
      from public.municipal_public_works_finance f where f.municipality_id=a.town_id and f.comparison_scope is not null
      order by f.fiscal_year desc,f.comparison_scope,f.scope limit 1
    ) own on true
    cross join lateral (
      select count(*) as peers, percentile_cont(0.5) within group(order by peer.direct)::numeric as middle,
        (count(*) filter(where peer.per_resident<own.per_resident)+0.5*count(*) filter(where peer.per_resident=own.per_resident))/nullif(count(*),0) as percentile
      from (
        select distinct on(p.town_id) p.town_id,p.direct,f.spending_dollars/p.population as per_resident
        from inputs p join public.municipal_public_works_finance f on f.municipality_id=p.town_id
        where p.town_id<>a.town_id and p.scope=a.scope and p.protocol=a.protocol
          and f.fiscal_year=own.fiscal_year and f.comparison_scope=own.comparison_scope
          and p.population between a.population*0.5 and a.population*2.0
          and p.density between a.density*0.5 and a.density*2.0
        order by p.town_id,f.scope
      ) peer
    ) spend
    where pop.peers>=10 and spend.peers>=10
  ), completed as (
    select c.*,round(0.75*c.direct+0.15*c.pop_score+0.10*c.resource_score,1) as total
    from components c
  )
  select c.slug,c.town,c.total,rank() over(order by c.total desc),c.window_end,c.method_version,
    round(c.direct,1),round(c.pop_score,1),round(c.resource_score,1),c.burden,c.pop_peers,c.finance_peers,
    c.fiscal_year,c.covered_units,c.eligible_units
  from completed c order by c.total desc,c.town,c.slug;
$$;

revoke all on function public.public_index_v2_rankings(text) from public;
grant execute on function public.public_index_v2_rankings(text) to anon, authenticated;
