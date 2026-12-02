alter table public.index_condition_snapshots
  alter column published_by drop not null,
  add column automated boolean not null default false,
  add constraint index_snapshot_publication_actor check (automated=(published_by is null));

create function public.compute_index_condition_snapshot(p_frame uuid,p_version text,p_window_end date,p_actor uuid)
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
  insert into public.index_condition_snapshots(frame_id,method_version,window_end,published_by,automated,status,score,components,
    effective_observations,covered_units,eligible_units,input_digest)
  values (p_frame,p_version,p_window_end,p_actor,p_actor is null,state,weighted,input_data,
    coalesce(c.effective_observations,0),coalesce(c.covered_units,0),coalesce(c.eligible_units,0),digest)
  returning id into snapshot;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values (p_actor,'publish_index_condition_snapshot',snapshot,case when p_actor is null then 'Scheduled calculation' else 'Published calculated condition snapshot' end,
    jsonb_build_object('frame',p_frame,'version',p_version,'window_end',p_window_end,'status',state));
  return snapshot;
end;
$$;

revoke all on function public.compute_index_condition_snapshot(uuid,text,date,uuid) from public,anon,authenticated;

create or replace function public.publish_index_condition_snapshot(p_frame uuid,p_version text,p_window_end date)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return public.compute_index_condition_snapshot(p_frame,p_version,p_window_end,(select auth.uid()));
end;
$$;

create function public.refresh_daily_index_snapshots()
returns void language plpgsql security definer set search_path='' as $$
declare
  candidate record;
  target_day date:=(now() at time zone 'America/New_York')::date-1;
  failure text;
begin
  for candidate in
    select distinct on (f.municipality_id) f.id as frame_id, m.version
    from public.index_sampling_frames f
    join public.index_method_versions m on m.comparison_class=f.comparison_class and m.allow_ranked_publication
    where f.approved_at<(target_day::timestamp + interval '1 day') at time zone 'America/New_York'
      and m.approved_at<(target_day::timestamp + interval '1 day') at time zone 'America/New_York'
    order by f.municipality_id,f.approved_at desc,f.id desc,m.approved_at desc,m.version desc
  loop
    begin
      perform public.compute_index_condition_snapshot(candidate.frame_id,candidate.version,target_day,null);
    exception when others then
      get stacked diagnostics failure=returned_sqlstate;
      insert into public.admin_audit_log(actor,action,reason,detail)
      values (null,'index_snapshot_batch_failed','Scheduled calculation failed',
        jsonb_build_object('frame',candidate.frame_id,'method',candidate.version,'window_end',target_day,'sqlstate',failure));
    end;
  end loop;
end;
$$;

revoke all on function public.refresh_daily_index_snapshots() from public,anon,authenticated;

do $schedule$
begin
  -- Disposable PostGIS does not bundle pg_cron. Production schedules on the database host.
  if exists(select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    execute 'select cron.schedule($1,$2,$3)'
      using 'common-index-daily','10 10 * * *','select public.refresh_daily_index_snapshots()';
  end if;
end
$schedule$;
