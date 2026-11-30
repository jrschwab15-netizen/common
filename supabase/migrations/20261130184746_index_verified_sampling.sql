create table public.index_sampling_frames (
  id uuid primary key default gen_random_uuid(),
  municipality_id uuid not null references public.municipalities,
  version text not null check (length(trim(version)) between 1 and 80),
  comparison_class text not null check (length(trim(comparison_class)) between 1 and 100),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$'),
  retrieved_on date not null,
  license text not null check (length(trim(license)) between 1 and 200),
  scope text not null check (length(trim(scope)) between 1 and 2000),
  protocol text not null check (length(trim(protocol)) between 1 and 2000),
  approved_by uuid not null references auth.users,
  approved_at timestamptz not null default now(),
  unique(municipality_id,version)
);

create table public.index_sampling_units (
  id uuid primary key default gen_random_uuid(),
  frame_id uuid not null references public.index_sampling_frames,
  source_key text not null check (length(trim(source_key)) between 1 and 200),
  name text not null check (length(trim(name)) between 2 and 120),
  place_type text not null check (place_type in ('park','playground','path','public facility')),
  geographic_stratum text not null check (length(trim(geographic_stratum)) between 1 and 120),
  responsibility_source text not null check (responsibility_source ~ '^https://[^[:space:]]+$'),
  accessibility_applicable boolean not null,
  scheduled_start date not null,
  scheduled_end date not null check (scheduled_end > scheduled_start),
  unique(frame_id, source_key)
);
create index index_frames_municipality_approved on public.index_sampling_frames(municipality_id,approved_at desc,id);
create index index_samples_frame_schedule on public.index_sampling_units(frame_id,scheduled_start,scheduled_end);
alter table public.index_sampling_frames enable row level security;
alter table public.index_sampling_units enable row level security;
revoke all on public.index_sampling_frames,public.index_sampling_units from public,anon,authenticated;
grant select on public.index_sampling_frames,public.index_sampling_units to service_role;

alter table public.public_space_assessments
  add column sampling_unit_id uuid references public.index_sampling_units;
create index index_assessments_unit_created on public.public_space_assessments(sampling_unit_id,created_at desc)
where sampling_unit_id is not null;

create function public.approve_index_sampling_frame(
  p_town_slug text, p_version text, p_comparison_class text, p_source_url text,
  p_retrieved_on date, p_license text, p_scope text, p_protocol text, p_units jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  town uuid;
  frame uuid;
  unit_count integer;
  area_count integer;
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Admin access with MFA is required';
  end if;
  if p_retrieved_on is null or p_retrieved_on > (now() at time zone 'America/New_York')::date
    or pg_catalog.jsonb_typeof(p_units) is distinct from 'array'
  then raise exception 'Source metadata and a unit inventory are required'; end if;
  unit_count := pg_catalog.jsonb_array_length(p_units);
  if unit_count not between 3 and 10000 then raise exception 'Expected 3–10,000 verified units'; end if;

  select id into strict town from public.municipalities where slug = p_town_slug;
  insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,
    license,scope,protocol,approved_by)
  values (town,trim(p_version),trim(p_comparison_class),trim(p_source_url),p_retrieved_on,
    trim(p_license),trim(p_scope),trim(p_protocol),(select auth.uid()))
  returning id into frame;

  insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,
    responsibility_source,accessibility_applicable,scheduled_start,scheduled_end)
  select frame,trim(u.source_key),trim(u.name),u.place_type,trim(u.geographic_stratum),
    trim(u.responsibility_source),u.accessibility_applicable,u.scheduled_start,u.scheduled_end
  from pg_catalog.jsonb_to_recordset(p_units) as u(source_key text,name text,place_type text,
    geographic_stratum text,responsibility_source text,accessibility_applicable boolean,scheduled_start date,scheduled_end date);

  select count(distinct geographic_stratum) into area_count
  from public.index_sampling_units where frame_id=frame;
  if area_count < 3 then raise exception 'The sampling frame requires at least three geographic areas'; end if;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values ((select auth.uid()), 'approve_index_sampling_frame',frame,'Approved sourced inventory and sampling protocol',
    jsonb_build_object('municipality_id',town,'unit_count',unit_count,'areas',area_count,'version',p_version));
  return frame;
end;
$$;
revoke all on function public.approve_index_sampling_frame(text,text,text,text,date,text,text,text,jsonb) from public,anon;
grant execute on function public.approve_index_sampling_frame(text,text,text,text,date,text,text,text,jsonb) to authenticated;

create function public.active_index_sampling_units(p_town_slug text)
returns table(id uuid,name text,place_type text,accessibility_applicable boolean,frame_version text)
language sql stable security definer set search_path = '' as $$
  with latest as (
    select f.id,f.version from public.index_sampling_frames f
    join public.municipalities m on m.id=f.municipality_id
    where m.slug=p_town_slug
    order by f.approved_at desc,f.id desc limit 1
  )
  select u.id,u.name,u.place_type,u.accessibility_applicable,latest.version
  from latest join public.index_sampling_units u on u.frame_id=latest.id
  where (now() at time zone 'America/New_York')::date>=u.scheduled_start
    and (now() at time zone 'America/New_York')::date<u.scheduled_end
  order by u.name,u.id limit 10000;
$$;
revoke all on function public.active_index_sampling_units(text) from public;
grant execute on function public.active_index_sampling_units(text) to anon,authenticated,service_role;

alter table public.public_space_assessments add column assessment_mode text not null default 'structured'
  check(assessment_mode in ('structured','positive'));

create function public.index_effective_observations(p_frame uuid,p_start timestamptz,p_end timestamptz)
returns table (unit_id uuid,contributor_id uuid,occurred_at timestamptz,condition_clear boolean,access_clear boolean)
language sql stable security invoker set search_path = '' as $$
  with entries as (
    select a.id,u.id as unit_id,a.user_id,a.created_at,
      case when review.actor is not null and review.actor<>a.user_id then review.decision
           when a.review_state='pending_review' or (a.review_state in ('accepted','rejected') and review.actor is null) then 'pending_review' end as review_state,
      floor(extract(epoch from a.created_at)/2592000) as bucket,
      case when a.cleanliness='concern' or a.maintenance='concern' then false
           when a.cleanliness='clear' or a.maintenance='clear' then true end as condition_clear,
      case when u.accessibility_applicable and a.access='concern' then false
           when u.accessibility_applicable and a.access='clear' then true end as access_clear
    from public.public_space_assessments a
    join public.index_sampling_units u on u.id=a.sampling_unit_id
    join public.index_sampling_frames f on f.id=u.frame_id and f.municipality_id=a.municipality_id
    left join lateral (
      select audit.actor,audit.detail->>'decision' as decision
      from public.admin_audit_log audit
      where audit.object_id=a.id and audit.action='review_space_assessment' and audit.created_at<p_end
      order by audit.created_at desc,audit.id desc limit 1
    ) review on true
    where u.frame_id=p_frame and a.created_at>=f.approved_at
      and a.created_at>=p_start and a.created_at<p_end
      and (a.created_at at time zone 'America/New_York')::date>=u.scheduled_start
      and (a.created_at at time zone 'America/New_York')::date<u.scheduled_end
      and a.user_id is not null and a.assessment_mode='structured'
  ), deduplicated as (
    select distinct on (e.unit_id,e.bucket) e.*
    from entries e
    where e.review_state='accepted'
    order by e.unit_id,e.bucket,e.created_at desc,e.id
  ), limited as (
    select d.*,row_number() over(partition by d.unit_id order by d.bucket desc) as recency
    from deduplicated d
    where not exists (
        select 1 from entries pending
        where pending.unit_id=d.unit_id and pending.bucket=d.bucket and pending.review_state='pending_review'
          and ((pending.condition_clear is not null and d.condition_clear is not null and pending.condition_clear<>d.condition_clear)
            or (pending.access_clear is not null and d.access_clear is not null and pending.access_clear<>d.access_clear))
      )
  )
  select l.unit_id,l.user_id,l.created_at,l.condition_clear,l.access_clear
  from limited l where l.recency<=3;
$$;
revoke all on function public.index_effective_observations(uuid,timestamptz,timestamptz) from public,anon,authenticated;

create function public.index_observation_components(p_frame uuid,p_start timestamptz,p_end timestamptz)
returns table (component text, score numeric, effective_observations bigint, contributors bigint,
  covered_units bigint, eligible_units bigint, observed_areas bigint, largest_contributor_share numeric)
language sql stable security invoker set search_path = '' as $$
  with denominators as (
    select v.component,u.geographic_stratum,count(*) as frame_units
    from public.index_sampling_units u
    cross join lateral (values ('condition',true),('accessibility',u.accessibility_applicable)) v(component,applicable)
    where u.frame_id=p_frame and v.applicable
    group by v.component,u.geographic_stratum
  ), values_by_observation as (
    select v.component,u.geographic_stratum,o.unit_id,o.contributor_id,v.clear
    from public.index_effective_observations(p_frame,p_start,p_end) o
    join public.index_sampling_units u on u.id=o.unit_id
    cross join lateral (values ('condition',o.condition_clear),('accessibility',o.access_clear)) v(component,clear)
    where v.clear is not null
  ), unit_means as (
    select component,geographic_stratum,unit_id,avg(case when clear then 1::numeric else 0::numeric end) as unit_mean
    from values_by_observation group by component,geographic_stratum,unit_id
  ), stratum_means as (
    select component,geographic_stratum,count(*) as covered,avg(unit_mean) as stratum_mean
    from unit_means group by component,geographic_stratum
  ), covered as (
    select d.component,sum(d.frame_units)::bigint as eligible,
      coalesce(sum(s.covered),0)::bigint as covered,
      count(s.geographic_stratum) as observed,
      count(*) as required,
      100*sum(s.stratum_mean*d.frame_units)/sum(d.frame_units) as candidate
    from denominators d left join stratum_means s using(component,geographic_stratum)
    group by d.component
  ), actors as (
    select component,contributor_id,count(*) as n
    from values_by_observation group by component,contributor_id
  ), sample as (
    select component,sum(n)::bigint as observations,count(*) as contributors,max(n) as maximum
    from actors group by component
  )
  select c.component,
    case when s.observations>=30 and s.contributors>=10 and c.observed>=3
      and c.observed=c.required and c.covered*10>=c.eligible*3 and s.maximum*5<=s.observations
      then c.candidate end,
    coalesce(s.observations,0),coalesce(s.contributors,0),c.covered,c.eligible,c.observed,
    s.maximum::numeric/nullif(s.observations,0)
  from covered c left join sample s using(component);
$$;
revoke all on function public.index_observation_components(uuid,timestamptz,timestamptz) from public,anon,authenticated;
