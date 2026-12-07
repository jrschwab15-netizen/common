-- Published issue rows are canonical. Multiple submissions may reference the same issue.
alter table public.issues add column if not exists first_published_at timestamptz;
alter table public.issues add column if not exists ever_published boolean not null default false;
update public.issues set ever_published=true where publication_status='published' and not ever_published;

create or replace function public.record_first_issue_publication()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op = 'UPDATE' and old.ever_published then
    new.first_published_at := old.first_published_at;
    new.ever_published := true;
  elsif new.publication_status = 'published' then
    new.first_published_at := statement_timestamp();
    new.ever_published := true;
  end if;
  return new;
end;
$$;

drop trigger if exists record_first_issue_publication on public.issues;
create trigger record_first_issue_publication before insert or update on public.issues
for each row execute function public.record_first_issue_publication();

create table if not exists public.report_index_snapshots (
  municipality_id uuid references public.municipalities on delete cascade,
  snapshot_day date,
  methodology text not null default 'published-reports-v2',
  as_of timestamptz not null,
  window_start timestamptz not null,
  reports integer not null,
  fixed integer not null,
  all_time_reports integer not null,
  all_time_fixed integer not null,
  population integer,
  density numeric,
  spending_year smallint,
  spending_per_resident numeric,
  statewide_median numeric,
  backlog_age_sum numeric not null,
  legacy_dates integer not null,
  incomplete_dates integer not null,
  resolution numeric,
  backlog numeric,
  burden numeric,
  resources numeric,
  score numeric(4,1),
  primary key (municipality_id, snapshot_day, methodology)
);

alter table public.report_index_snapshots enable row level security;
revoke all on public.report_index_snapshots from public,anon,authenticated;
grant select on public.report_index_snapshots to anon,authenticated;
drop policy if exists report_index_read on public.report_index_snapshots;
create policy report_index_read on public.report_index_snapshots for select to anon,authenticated using (true);

create table if not exists public.report_index_refresh_retry (
  singleton boolean primary key default true check(singleton),
  requested_at timestamptz not null default now(),
  last_error text not null
);
alter table public.report_index_refresh_retry enable row level security;
revoke all on public.report_index_refresh_retry from public,anon,authenticated;

create or replace function public.score_published_issues(
  n integer, f integer, age_sum numeric, population integer, density numeric,
  expenditure numeric, median_expenditure numeric
) returns table(resolution numeric,backlog numeric,burden numeric,resources numeric,score numeric)
language sql immutable set search_path='' as $$
  with components as (
    select 100*(f+2.5)/(n+5) r, 100*(1-age_sum/(n+5)) a,
      case when population > 0 then 100/(1+2000.0*(n-f)/
        (population*least(3,greatest(1,sqrt(greatest(density,0)/500))))) else 50 end b
    where n > 0
  ), weighted as (
    select *, case when expenditure >= 0 and median_expenditure > 0
      then 100-(100-b)*least(1,expenditure/(2*median_expenditure)) else 50 end e
    from components
  )
  select r,a,b,e,round(least(100,greatest(0,.45*r+.25*a+.20*b+.10*e)),1)
  from weighted
$$;

create or replace function public.refresh_report_index()
returns void language plpgsql security definer set search_path='' as $$
declare
  calculated_at timestamptz;
begin
  perform pg_advisory_xact_lock(19287, 2);
  calculated_at := clock_timestamp();
  insert into public.report_index_snapshots (
    municipality_id,snapshot_day,as_of,window_start,reports,fixed,all_time_reports,all_time_fixed,
    population,density,spending_year,spending_per_resident,statewide_median,backlog_age_sum,
    legacy_dates,incomplete_dates,resolution,backlog,burden,resources,score
  )
  with comparable_finance as (
    select f.municipality_id,f.fiscal_year,f.spending_dollars/d.population per_resident
    from public.municipal_public_works_finance f
    join public.data_sources source on source.id=f.source_id
      and source.metadata @> '{"verified": true}'::jsonb
    join public.municipal_demographics d on d.municipality_id=f.municipality_id
      and d.vintage=f.fiscal_year and d.population>0
    join public.municipalities m on m.id=f.municipality_id and m.state_code='MA'
    where f.status='actual' and f.scope='MA DLS Schedule A · General Fund Public Works'
  ), medians as (
    select fiscal_year,percentile_cont(.5) within group (order by per_resident)::numeric median
    from comparable_finance group by fiscal_year
  ), published as (
    select municipality_id, first_published_at,
      case when isfinite(coalesce(first_published_at,first_reported_at))
        then coalesce(first_published_at,first_reported_at) end issue_date,
      maintenance_status='verified_fixed' as fixed
    from public.issues
    where publication_status='published' and (geo_status='reported_unverified' or (geo_status='eligible_verified' and media_approved))
  ), totals as (
    select municipality_id,count(*)::integer all_reports,count(*) filter(where fixed)::integer all_fixed
    from published group by municipality_id
  ), cohort as (
    select municipality_id,count(*)::integer reports,count(*) filter(where fixed)::integer fixed,
      count(*) filter(where first_published_at is null and issue_date is not null)::integer legacy_dates,
      count(*) filter(where issue_date is null or issue_date > calculated_at)::integer incomplete_dates,
      coalesce(sum(case when not fixed then case when issue_date is null then .5 else
        least(1,greatest(0,extract(epoch from calculated_at-issue_date)/7776000)) end end),0) age_sum
    from published
    where not fixed or issue_date is null or issue_date >= calculated_at - interval '365 days'
    group by municipality_id
  )
  select town.id,(calculated_at at time zone 'America/New_York')::date,
    calculated_at,calculated_at-interval '365 days',
    coalesce(c.reports,0),coalesce(c.fixed,0),coalesce(t.all_reports,0),coalesce(t.all_fixed,0),
    d.population,d.density,finance.fiscal_year,finance.per_resident,finance.median,
    coalesce(c.age_sum,0),coalesce(c.legacy_dates,0),coalesce(c.incomplete_dates,0),
    s.resolution,s.backlog,s.burden,s.resources,s.score
  from public.municipalities town
  left join totals t on t.municipality_id=town.id
  left join cohort c on c.municipality_id=town.id
  left join lateral (
    select population,1000000.0*population/nullif(land_square_meters,0) density
    from public.municipal_demographics where municipality_id=town.id order by vintage desc limit 1
  ) d on true
  left join lateral (
    select f.fiscal_year,f.per_resident,m.median from comparable_finance f
    join medians m using(fiscal_year) where f.municipality_id=town.id
    order by f.fiscal_year desc limit 1
  ) finance on true
  left join lateral public.score_published_issues(c.reports,c.fixed,c.age_sum,d.population,d.density,
    finance.per_resident,finance.median) s on true
  where town.state_code='MA' and town.official_state_id ~ '^[0-9]{1,3}$'
  on conflict (municipality_id,snapshot_day,methodology) do update set
    as_of=excluded.as_of,window_start=excluded.window_start,reports=excluded.reports,fixed=excluded.fixed,
    all_time_reports=excluded.all_time_reports,all_time_fixed=excluded.all_time_fixed,population=excluded.population,
    density=excluded.density,spending_year=excluded.spending_year,spending_per_resident=excluded.spending_per_resident,
    statewide_median=excluded.statewide_median,backlog_age_sum=excluded.backlog_age_sum,legacy_dates=excluded.legacy_dates,
    incomplete_dates=excluded.incomplete_dates,resolution=excluded.resolution,backlog=excluded.backlog,
    burden=excluded.burden,resources=excluded.resources,score=excluded.score;
  delete from public.report_index_refresh_retry where singleton;
end;
$$;

revoke all on function public.refresh_report_index() from public,anon,authenticated;
grant execute on function public.refresh_report_index() to service_role;

create or replace view public.latest_report_index with (security_invoker=true) as
select town.slug,town.name,s.*,
  case when s.score>=90 then 'A' when s.score>=80 then 'B' when s.score>=70 then 'C'
    when s.score>=60 then 'D' when s.score is not null then 'F' end grade,
  case when s.score is not null then rank() over(order by s.score desc nulls last) end rank,
  case when s.reports>=30 then 'Developing coverage' when s.reports>=10 then 'Preliminary'
    when s.reports>0 then 'Early' end confidence
from (
  select distinct on (municipality_id) *
  from public.report_index_snapshots where methodology='published-reports-v2'
  order by municipality_id,snapshot_day desc
) s join public.municipalities town on town.id=s.municipality_id;

grant select on public.latest_report_index to anon,authenticated;

create or replace function public.refresh_report_index_after_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform public.refresh_report_index();
  return null;
exception when others then
  insert into public.report_index_refresh_retry(singleton,last_error) values(true,sqlstate)
  on conflict(singleton) do update set requested_at=now(),last_error=excluded.last_error;
  return null;
end;
$$;
revoke all on function public.refresh_report_index_after_change() from public,anon,authenticated;

drop trigger if exists refresh_report_index_issues on public.issues;
create trigger refresh_report_index_issues after insert or delete or
update of publication_status,maintenance_status,municipality_id,first_reported_at,geo_status,media_approved on public.issues
for each statement execute function public.refresh_report_index_after_change();

drop trigger if exists refresh_report_index_finance on public.municipal_public_works_finance;
create trigger refresh_report_index_finance after insert or update or delete on public.municipal_public_works_finance
for each statement execute function public.refresh_report_index_after_change();

drop trigger if exists refresh_report_index_demographics on public.municipal_demographics;
create trigger refresh_report_index_demographics after insert or update or delete on public.municipal_demographics
for each statement execute function public.refresh_report_index_after_change();

do $schedule$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    execute 'select cron.schedule($1,$2,$3)'
      using 'common-index-daily','10 10 * * *','select public.refresh_report_index()';
    execute 'select cron.schedule($1,$2,$3)'
      using 'common-index-retry','*/10 * * * *',
        'select public.refresh_report_index() where exists(select from public.report_index_refresh_retry)';
  end if;
end
$schedule$;

select public.refresh_report_index();
