alter table public.public_space_assessments add column early_condition_score smallint
  check (early_condition_score in (0,25,50,75,100) and assessment_mode='structured');

create function public.town_condition_progress(p_town text)
returns table (calculated_at timestamptz, frame_approved boolean, method_approved boolean,
  effective_observations bigint, contributors_ready boolean, areas bigint, covered bigint, eligible bigint,
  concentration_ready boolean, mature_resolution_ready boolean, recurrence_ready boolean,
  early_units bigint, early_score numeric)
language sql stable security definer set search_path = '' as $$
  with boundary as (
    select now() as ends_at, ((now() at time zone 'America/New_York')::date-89)::timestamp
      at time zone 'America/New_York' as starts_at
  ), town as (
    select id from public.municipalities where slug=p_town
  ), frame as (
    select f.id, f.comparison_class from public.index_sampling_frames f join town on town.id=f.municipality_id
    order by f.approved_at desc,f.id desc limit 1
  ), method as (
    select m.version from public.index_method_versions m join frame using(comparison_class)
    where m.allow_ranked_publication order by m.approved_at desc,m.version desc limit 1
  ), early_people as (
    select distinct on (a.sampling_unit_id, day.observed_on, a.user_id)
      a.sampling_unit_id,day.observed_on,a.early_condition_score
    from public.public_space_assessments a join town on town.id=a.municipality_id
    join public.index_sampling_units u on u.id=a.sampling_unit_id
    join public.index_sampling_frames f on f.id=u.frame_id and f.municipality_id=town.id
    cross join boundary b
    cross join lateral (select (a.created_at at time zone 'America/New_York')::date as observed_on) day
    where a.review_state='accepted' and a.assessment_mode='structured'
      and a.early_condition_score is not null and a.user_id is not null
      and a.created_at>=greatest(b.starts_at,f.approved_at) and a.created_at<b.ends_at
      and day.observed_on>=u.scheduled_start and day.observed_on<u.scheduled_end
    order by a.sampling_unit_id,day.observed_on,a.user_id,a.created_at desc,a.id desc
  ), early_sites as (
    select avg(early_condition_score) as site_score from early_people group by sampling_unit_id,observed_on
  ), early as (
    select count(*) as units,sum(site_score) as score_sum from early_sites
  )
  select b.ends_at, f.id is not null, m.version is not null,
    coalesce(c.effective_observations,0),coalesce(c.contributors>=10,false),
    coalesce(c.observed_areas,0),coalesce(c.covered_units,0),coalesce(c.eligible_units,0),
    case when c.contributors>=10 then c.largest_contributor_share<=0.20 end,
    case when m.version is not null then o.resolution is not null end,
    case when m.version is not null then o.recurrence is not null end,
    e.units, case when e.units>0 then round((e.score_sum+1000)/(e.units+20),1) end
  from town cross join boundary b cross join early e
  left join frame f on true left join method m on true
  left join lateral (
    select * from public.index_observation_components(f.id,b.starts_at,b.ends_at) where component='condition'
  ) c on f.id is not null
  left join lateral public.index_outcome_components(f.id,m.version,b.starts_at,b.ends_at) o on m.version is not null;
$$;

revoke all on function public.town_condition_progress(text) from public;
grant execute on function public.town_condition_progress(text) to anon, authenticated;
