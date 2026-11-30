create table public.index_method_versions (
  version text primary key check (length(trim(version)) between 1 and 80),
  comparison_class text not null check (length(trim(comparison_class)) between 1 and 100),
  methodology_source text not null check (methodology_source ~ '^https://[^[:space:]]+$'),
  description text not null check (length(trim(description)) between 1 and 2000),
  allow_ranked_publication boolean not null default false,
  approved_by uuid not null references auth.users,
  approved_at timestamptz not null default now()
);
create table public.index_response_targets (
  method_version text references public.index_method_versions,
  category text not null,
  calendar_days integer not null check (calendar_days between 1 and 365),
  target_type text not null check (target_type in ('common_benchmark','authority_sla')),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$'),
  primary key(method_version,category)
);
create table public.index_issue_events (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues,
  unit_id uuid references public.index_sampling_units,
  originating_check uuid unique references public.community_checks,
  invalidated_at timestamptz,
  kind text not null check (kind in ('authority_receipt','verified_open','verified_fixed','verified_reopened','independent_followup')),
  severity text check (severity in ('low','moderate','high','critical_non_emergency')),
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$'),
  moderator uuid not null references auth.users,
  unique(issue_id,kind,occurred_at),
  check (kind not in ('verified_open','verified_reopened') or (severity is not null and unit_id is not null))
);
create index index_issue_events_timeline on public.index_issue_events(issue_id,occurred_at,kind);
create index index_issue_events_units on public.index_issue_events(unit_id,occurred_at) where unit_id is not null;

create table public.index_condition_snapshots (
  id uuid primary key default gen_random_uuid(),
  revision bigint generated always as identity unique,
  frame_id uuid not null references public.index_sampling_frames,
  method_version text not null references public.index_method_versions,
  window_end date not null,
  published_at timestamptz not null default now(),
  input_digest text not null,
  published_by uuid not null references auth.users,
  status text not null check (status in ('INSUFFICIENT_DATA','PARTIAL_DATA','PROVISIONAL','RANKED')),
  score numeric,
  components jsonb not null,
  effective_observations bigint not null,
  covered_units bigint not null,
  eligible_units bigint not null,
  check ((score is not null) = (status in ('PROVISIONAL','RANKED')))
);
create index index_snapshots_latest on public.index_condition_snapshots(window_end desc,method_version,frame_id,published_at desc);
alter table public.index_method_versions enable row level security;
alter table public.index_response_targets enable row level security;
alter table public.index_issue_events enable row level security;
alter table public.index_condition_snapshots enable row level security;
revoke all on public.index_method_versions,public.index_response_targets,public.index_issue_events,
  public.index_condition_snapshots from public,anon,authenticated;

create function public.approve_index_method(p_version text,p_class text,p_source text,p_description text,
  p_allow_ranked boolean,p_targets jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if jsonb_typeof(p_targets) is distinct from 'array' or jsonb_array_length(p_targets)=0 then
    raise exception 'Approved response targets are required';
  end if;
  insert into public.index_method_versions(version,comparison_class,methodology_source,description,allow_ranked_publication,approved_by)
  values (trim(p_version),trim(p_class),trim(p_source),trim(p_description),p_allow_ranked,(select auth.uid()));
  insert into public.index_response_targets(method_version,category,calendar_days,target_type,source_url)
  select trim(p_version),trim(target.category),target.calendar_days,target.target_type,trim(target.source_url)
  from jsonb_to_recordset(p_targets) target(category text,calendar_days integer,target_type text,source_url text);
  insert into public.admin_audit_log(actor,action,reason,detail)
  values ((select auth.uid()),'approve_index_method','Approved versioned methodology and response targets',jsonb_build_object('version',trim(p_version)));
end;
$$;

create function public.record_index_issue_event(p_public_id uuid,p_unit uuid,p_kind text,p_severity text,
 p_occurred_at timestamptz,p_source text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  issue public.issues;
  inserted uuid;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  select * into strict issue from public.issues i where i.public_id=p_public_id
    and i.geo_status='eligible_verified' and i.publication_status='published';
  if p_occurred_at is null or p_occurred_at > now() or p_occurred_at < issue.first_reported_at then
    raise exception 'The evidence date is outside the issue timeline';
  end if;
  if p_unit is not null and not exists (
    select 1 from public.index_sampling_units u join public.index_sampling_frames f on f.id=u.frame_id
    where u.id=p_unit and f.municipality_id=issue.municipality_id
  ) then raise exception 'The unit does not match the issue municipality'; end if;
  if (p_kind in ('verified_fixed','independent_followup','verified_reopened'))
    and exists(select 1 from public.submissions s where s.issue_id=issue.id and s.user_id=(select auth.uid()))
  then raise insufficient_privilege using message='Independent review is required'; end if;

  insert into public.index_issue_events(issue_id,unit_id,kind,severity,occurred_at,source_url,moderator)
  values (issue.id,p_unit,p_kind,p_severity,p_occurred_at,trim(p_source),(select auth.uid()))
  on conflict (issue_id,kind,occurred_at) do nothing
  returning id into inserted;
  if inserted is not null then
    insert into public.admin_audit_log(actor,action,object_id,reason,detail)
    values ((select auth.uid()),'record_index_issue_evidence',inserted,'Reviewed canonical issue evidence',
      jsonb_build_object('issue_id',issue.id,'kind',p_kind));
  end if;
end;
$$;

create function public.index_outcome_components(p_frame uuid,p_version text,p_start timestamptz,p_end timestamptz)
returns table(resolution numeric,severity numeric,recurrence numeric,mature_receipts bigint,
 mature_followups bigint,adequate_followups bigint)
language sql stable security invoker set search_path = '' as $$
  with events as (
    select e.*,i.category
    from public.index_issue_events e
    join public.issues i on i.id=e.issue_id
    join public.index_sampling_frames f on f.municipality_id=i.municipality_id and f.id=p_frame
    where e.recorded_at<p_end and e.occurred_at<p_end
      and (e.invalidated_at is null or e.invalidated_at>=p_end)
      and i.geo_status='eligible_verified' and i.publication_status='published'
  ), receipts as (
    select e.issue_id,e.category,min(e.occurred_at) as receipt
    from events e where e.kind='authority_receipt' group by e.issue_id,e.category
  ), deadlines as (
    select r.issue_id,r.receipt,((r.receipt at time zone 'America/New_York')+
      t.calendar_days*interval '1 day') at time zone 'America/New_York' as deadline
    from receipts r join public.index_response_targets t on t.method_version=p_version and t.category=r.category
    where r.receipt>=p_start
  ), resolution_counts as (
    select count(*) as mature,count(*) filter(where (
      select e.kind from events e where e.issue_id=d.issue_id and e.occurred_at>=d.receipt and e.occurred_at<=d.deadline
        and e.kind in ('verified_fixed','verified_reopened')
      order by e.occurred_at desc,(e.kind='verified_reopened') desc,e.id limit 1
    )='verified_fixed') as successes from deadlines d where d.deadline<=p_end
  ), fixes as (
    select distinct on(e.issue_id) e.issue_id,e.unit_id,e.category,e.occurred_at as fixed_at
    from events e where e.kind='verified_fixed' and e.occurred_at>=p_start
    order by e.issue_id,e.occurred_at desc,e.id
  ), followups as (
    select f.*,
      exists(select 1 from events e where e.kind='verified_reopened'
        and (e.issue_id=f.issue_id or (f.unit_id is not null and e.unit_id=f.unit_id and e.category=f.category))
        and e.occurred_at>f.fixed_at and e.occurred_at<=f.fixed_at+interval '30 days') as recurred,
      exists(select 1 from events e where e.issue_id=f.issue_id and e.kind='independent_followup'
        and e.occurred_at>=f.fixed_at+interval '21 days' and e.occurred_at<=f.fixed_at+interval '30 days') as checked
    from fixes f where f.fixed_at+interval '30 days'<=p_end
  ), recurrence_counts as (
    select count(*) as mature,count(*) filter(where recurred or checked) as adequate,
      count(*) filter(where checked and not recurred) as successes from followups
  ), burden_input as (
    select o.*,u.geographic_stratum,burden.maximum,
      case when burden.maximum is not null then burden.maximum when o.condition_clear then 0::numeric end as burden
    from public.index_effective_observations(p_frame,p_start,p_end) o
    join public.index_sampling_units u on u.id=o.unit_id
    left join lateral (
      select max((case e.severity when 'low' then .25 when 'moderate' then .5 when 'high' then .75 else 1 end) *
        (case when o.occurred_at-e.occurred_at < interval '8 days' then .5
              when o.occurred_at-e.occurred_at < interval '31 days' then .75 else 1 end)) as maximum
      from events e where e.unit_id=o.unit_id and e.kind in ('verified_open','verified_reopened')
        and e.occurred_at<=o.occurred_at and not exists(
          select 1 from events close where close.issue_id=e.issue_id and close.kind='verified_fixed'
            and close.occurred_at>=e.occurred_at and close.occurred_at<=o.occurred_at
        )
    ) burden on true
    where o.condition_clear is not null
  ), burden_units as (
    select unit_id,geographic_stratum,avg(burden) as mean from burden_input where burden is not null
    group by unit_id,geographic_stratum
  ), burden_areas as (
    select geographic_stratum,count(*) as covered,avg(mean) as mean
    from burden_units group by geographic_stratum
  ), required_areas as (
    select geographic_stratum,count(*) as units from public.index_sampling_units where frame_id=p_frame
    group by geographic_stratum
  ), burden_summary as (
    select count(*) as areas,count(b.geographic_stratum) as observed_areas,sum(r.units) as eligible,
      sum(b.covered) as covered,100*(1-sum(b.mean*r.units)/sum(r.units)) as candidate
    from required_areas r left join burden_areas b using(geographic_stratum)
  ), burden_actors as (
    select count(*) as contributors, sum(n) as observations, max(n) as biggest
    from (select contributor_id,count(*) as n from burden_input where burden is not null group by contributor_id) a
  )
  select case when r.mature>=20 then 100*r.successes::numeric/r.mature end,
    case when b.observed_areas>=3 and b.areas=b.observed_areas and b.covered*10>=b.eligible*3
      and a.contributors>=10 and a.observations>=30 and a.biggest*5<=a.observations then b.candidate end,
    case when p.adequate>=20 and p.adequate*10>=p.mature*7 then 100*p.successes::numeric/p.adequate end,
    r.mature,p.mature,p.adequate
  from resolution_counts r cross join recurrence_counts p cross join burden_summary b cross join burden_actors a;
$$;
revoke all on function public.index_outcome_components(uuid,text,timestamptz,timestamptz) from public,anon,authenticated;

create function public.publish_index_condition_snapshot(p_frame uuid,p_version text,p_window_end date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  frame public.index_sampling_frames;
  method public.index_method_versions;
  c record;
  a record;
  outcomes record;
  starts_at timestamptz;
  ends_at timestamptz;
  snapshot uuid;
  state text;
  weighted numeric;
  input_data jsonb;
  digest text;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_window_end is null or p_window_end>=(now() at time zone 'America/New_York')::date then
    raise exception 'Choose a completed 90-day window';
  end if;
  select * into strict frame from public.index_sampling_frames where id=p_frame;
  select * into strict method from public.index_method_versions where version=p_version;
  if frame.comparison_class<>method.comparison_class then raise exception 'Frame and method comparison classes differ'; end if;
  starts_at:=(p_window_end-89)::timestamp at time zone 'America/New_York';
  ends_at:=(p_window_end+1)::timestamp at time zone 'America/New_York';
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_frame::text||':'||p_version||':'||p_window_end::text,721));
  select * into c from public.index_observation_components(p_frame,starts_at,ends_at) where component='condition';
  select * into a from public.index_observation_components(p_frame,starts_at,ends_at) where component='accessibility';
  select * into outcomes from public.index_outcome_components(p_frame,p_version,starts_at,ends_at);
  if c.score is null then state:='INSUFFICIENT_DATA';
  elsif a.score is null or outcomes.resolution is null or outcomes.severity is null or outcomes.recurrence is null
  then state:='PARTIAL_DATA';
  else
    weighted:=round(.40*c.score+.25*outcomes.resolution+.15*outcomes.severity+.10*outcomes.recurrence+.10*a.score,1);
    state:=case when method.allow_ranked_publication and c.effective_observations>=100 then 'RANKED' else 'PROVISIONAL' end;
  end if;
  input_data:=jsonb_build_object('condition',c.score,'resolution',outcomes.resolution,'severity',outcomes.severity,
      'recurrence',outcomes.recurrence,'accessibility',a.score,'mature_receipts',outcomes.mature_receipts,
      'mature_followups',outcomes.mature_followups,'adequate_followups',outcomes.adequate_followups);
  select md5(jsonb_build_object('components',input_data,'status',state,'score',weighted,
    'observations',(select coalesce(jsonb_agg(to_jsonb(o) order by o.unit_id,o.occurred_at,o.contributor_id),'[]'::jsonb)
      from public.index_effective_observations(p_frame,starts_at,ends_at) o),
    'issue_events',(select coalesce(jsonb_agg(jsonb_build_array(e.id,e.invalidated_at) order by e.id),'[]'::jsonb)
      from public.index_issue_events e join public.issues i on i.id=e.issue_id
      where i.municipality_id=frame.municipality_id and e.recorded_at<ends_at and e.occurred_at<ends_at))::text)
  into digest;
  select latest.id into snapshot from (
    select s.id,s.input_digest from public.index_condition_snapshots s
    where s.frame_id=p_frame and s.method_version=p_version and s.window_end=p_window_end
    order by s.revision desc limit 1
  ) latest where latest.input_digest=digest;
  if found then return snapshot; end if;
  insert into public.index_condition_snapshots(frame_id,method_version,window_end,published_by,status,score,components,
    effective_observations,covered_units,eligible_units,input_digest)
  values (p_frame,p_version,p_window_end,(select auth.uid()),state,weighted,input_data,
    coalesce(c.effective_observations,0),coalesce(c.covered_units,0),coalesce(c.eligible_units,0),digest)
  returning id into snapshot;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values ((select auth.uid()),'publish_index_condition_snapshot',snapshot,'Published calculated condition snapshot',
    jsonb_build_object('frame',p_frame,'version',p_version,'window_end',p_window_end,'status',state));
  return snapshot;
end;
$$;

create function public.index_admin_configuration()
returns table (frames jsonb,methods jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query
  select coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'town',m.name,'version',f.version) order by m.name,f.approved_at desc)
    from public.index_sampling_frames f join public.municipalities m on m.id=f.municipality_id),'[]'::jsonb),
    coalesce((select jsonb_agg(v.version order by v.approved_at desc) from public.index_method_versions v),'[]'::jsonb);
end;
$$;

create function public.public_index_condition_rankings()
returns table (slug text,town text,status text,score numeric,rank bigint,window_end date,method_version text,
  frame_version text,effective_observations bigint,covered_units bigint,eligible_units bigint,
  change_from_previous numeric,components jsonb,published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with cohort as (
    select s.window_end,s.method_version
    from public.index_condition_snapshots s join public.index_method_versions v on v.version=s.method_version
    order by s.window_end desc,v.approved_at desc,s.published_at desc,s.revision desc limit 1
  ), latest as (
    select distinct on (f.municipality_id) s.*,f.municipality_id,f.version as frame_version
    from cohort join public.index_condition_snapshots s using(window_end,method_version)
    join public.index_sampling_frames f on f.id=s.frame_id
    order by f.municipality_id,s.published_at desc,s.revision desc
  ), ranked as (
    select l.id,rank() over(order by l.score desc) as place from latest l where l.status='RANKED'
  )
  select m.slug,m.name,l.status,l.score,r.place,l.window_end,l.method_version,l.frame_version,
    l.effective_observations,l.covered_units,l.eligible_units,l.score-prior.score,
    case when l.status='INSUFFICIENT_DATA' then null else l.components || jsonb_build_object(
      'mature_receipts',case when (l.components->>'mature_receipts')::bigint not between 1 and 4 then l.components->'mature_receipts' end,
      'mature_followups',case when (l.components->>'mature_followups')::bigint not between 1 and 4 then l.components->'mature_followups' end,
      'adequate_followups',case when (l.components->>'adequate_followups')::bigint not between 1 and 4 then l.components->'adequate_followups' end
    ) end,l.published_at
  from latest l join public.municipalities m on m.id=l.municipality_id
  left join ranked r on r.id=l.id
  left join lateral (
    select p.score from public.index_condition_snapshots p
    where p.frame_id=l.frame_id and p.method_version=l.method_version and p.window_end<l.window_end
    order by p.window_end desc,p.published_at desc,p.revision desc limit 1
  ) prior on true
  order by case l.status when 'RANKED' then 0 when 'PROVISIONAL' then 1 else 2 end,r.place,m.name,m.id;
$$;

revoke all on function public.approve_index_method(text,text,text,text,boolean,jsonb),
  public.record_index_issue_event(uuid,uuid,text,text,timestamptz,text),
  public.publish_index_condition_snapshot(uuid,text,date),public.index_admin_configuration(),
  public.public_index_condition_rankings() from public,anon;
grant execute on function public.approve_index_method(text,text,text,text,boolean,jsonb),
  public.record_index_issue_event(uuid,uuid,text,text,timestamptz,text),
  public.publish_index_condition_snapshot(uuid,text,date),public.index_admin_configuration() to authenticated;
grant execute on function public.public_index_condition_rankings() to anon,authenticated;
