begin;
do $$
declare
  town uuid;
  frame uuid;
  moderator uuid := gen_random_uuid();
  contributors uuid[] := array[]::uuid[];
  issue uuid;
  observation uuid;
  unit uuid;
  window_end date := (now() at time zone 'America/New_York')::date-1;
  cutoff timestamptz := (window_end+1)::timestamp at time zone 'America/New_York';
  record_snapshot uuid;
  result jsonb;
  measured record;
  comparison_town uuid;
  comparison_frame uuid;
  fixture_score numeric;
  fixture_index integer := 0;
  kind text;
  when_at timestamptz;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'index-moderator@example.invalid',now(),'{"report_reward_moderator": true}');
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);

  insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,
    license,scope,protocol,approved_by,approved_at)
  values(town,'complete-fixture','fixture','https://example.invalid/inventory',
    window_end-89,'Fixture license','Fixture scope','Fixture protocol',moderator,cutoff-interval '89 days')
  returning id into frame;
  perform public.approve_index_method('fixture-v1','fixture','https://example.invalid/method','Fixture method',true,
    '[{"category":"Litter / public bins","calendar_days":7,"target_type":"common_benchmark","source_url":"https://example.invalid/target"}]');

  for i in 1..10 loop
    contributors:=array_append(contributors,gen_random_uuid());
    insert into auth.users(id) values(contributors[i]);
  end loop;
  for i in 1..100 loop
    insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,responsibility_source,
      accessibility_applicable,scheduled_start,scheduled_end)
    values(frame,i::text,'Fixture '||i,'park',(i%3)::text,'https://example.invalid/responsibility',true,window_end-89,window_end+1)
    returning id into unit;
    insert into public.public_space_assessments(idempotency_key,user_id,municipality_id,place_name,place_type,
      cleanliness,maintenance,access,receipt_hash,sampling_unit_id,created_at,review_state)
    values(gen_random_uuid(),contributors[(i-1)%10+1],town,'Fixture','park','clear','clear','clear',
      gen_random_uuid()::text,unit,cutoff-interval '2 hours','accepted') returning id into observation;
    insert into public.admin_audit_log(actor,action,object_id,reason,detail,created_at)
    values(moderator,'review_space_assessment',observation,'Fixture','{"decision":"accepted"}',cutoff-interval '1 hour');
    if i=1 and not exists(select from public.index_observation_components(frame,cutoff-interval '90 days',cutoff)
      where component='condition' and effective_observations=1 and score is null)
    then raise exception 'CI-02: a single positive observation must have no score'; end if;
  end loop;

  insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,
    responsibility_source,accessibility_applicable,scheduled_start,scheduled_end)
  select frame,'unobserved-'||i,'Fixture','park',(i%3)::text,'https://example.invalid/responsibility',true,
    window_end-89,window_end+1 from generate_series(1,900) i;
  if not exists(select from public.index_observation_components(frame,cutoff-interval '90 days',cutoff)
    where component='condition' and effective_observations=100 and covered_units=100 and eligible_units=1000 and score is null)
  then raise exception 'CI-04: 100 observations covering only 10 percent must have no score'; end if;
  delete from public.index_sampling_units where frame_id=frame and source_key like 'unobserved-%';

  result:=public.preview_index_snapshot_batch(array[frame],'fixture-v1',window_end);
  if result->0->>'status' is distinct from 'PARTIAL_DATA' or exists(
    select from public.index_condition_snapshots where frame_id=frame)
    or exists(select from public.admin_audit_log where reason='Preview')
  then raise exception 'Preview must calculate coverage without publishing a snapshot or publication audit'; end if;
  record_snapshot:=public.publish_index_condition_snapshot(frame,'fixture-v1',window_end);
  if not exists(select 1 from public.index_condition_snapshots where id=record_snapshot
      and status='PARTIAL_DATA' and score is null) then
    raise exception 'Observation coverage alone must not produce an index score';
  end if;
  update public.index_condition_snapshots
  set components=components||'{"mature_receipts":4,"mature_followups":1,"adequate_followups":0}'::jsonb
  where id=record_snapshot;
  if not exists(
    select 1 from public.public_index_condition_rankings()
    where status='PARTIAL_DATA' and published_at is not null
      and components->>'mature_receipts' is null and components->>'mature_followups' is null
      and components->>'adequate_followups'='0'
  ) then
    raise exception 'Public projection must show update time and suppress small outcome cohorts';
  end if;

  for i in 1..20 loop
    insert into public.issues(municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values(town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,cutoff-interval '60 days')
    returning id into issue;
    for kind,when_at in values
      ('authority_receipt',cutoff-interval '58 days'),
      ('verified_fixed',cutoff-interval '55 days'),
      ('independent_followup',cutoff-interval '30 days')
    loop
      insert into public.index_issue_events(issue_id,kind,occurred_at,recorded_at,source_url,moderator)
      values(issue,kind,when_at,when_at,'https://example.invalid/evidence',moderator);
    end loop;
  end loop;

  record_snapshot:=public.publish_index_condition_snapshot(frame,'fixture-v1',window_end);
  if not exists(select 1 from public.index_condition_snapshots where id=record_snapshot and status='RANKED' and score=100) then
    raise exception 'Complete eligible evidence must produce the expected weighted index';
  end if;
  if public.publish_index_condition_snapshot(frame,'fixture-v1',window_end) is distinct from record_snapshot then
    raise exception 'Recalculation with the same input must be idempotent';
  end if;
  result:=public.publish_index_snapshot_batch(array[frame,gen_random_uuid()],'fixture-v1',window_end,'Fixture rollback');
  if (result->>'published')::boolean or (select count(*) from public.index_condition_snapshots where frame_id=frame)<>2 then
    raise exception 'Failed batch must preserve the last published cohort';
  end if;
  if not exists(select 1 from public.public_index_condition_rankings() where rank=1 and score=100 and effective_observations=100) then
    raise exception 'Expected the same approved score and rank in the public projection';
  end if;
  -- CI-07/CI-30: withdraw one observation, then restore the original evidence.
  update public.public_space_assessments set sampling_unit_id=null where id=observation;
  perform public.publish_index_condition_snapshot(frame,'fixture-v1',window_end);
  if not exists(select from public.public_index_condition_rankings()
    where status='PROVISIONAL' and effective_observations=99 and rank is null)
  then raise exception 'CI-07: 99 observations should publish a provisional unranked snapshot'; end if;
  update public.public_space_assessments set sampling_unit_id=unit where id=observation;
  if public.publish_index_condition_snapshot(frame,'fixture-v1',window_end)=record_snapshot
  then raise exception 'CI-30: restoring prior inputs must supersede the provisional revision'; end if;
  if not exists(select from public.public_index_condition_rankings()
    where effective_observations=100 and rank=1 and score=100)
  then raise exception 'CI-30: public ranking did not recover after correction'; end if;
  -- CI-15 through CI-18. Test with a recent receipt, a closed case without a receipt,
  -- and five prior fix events invalidated before the historical cutoff.
  update public.index_issue_events set invalidated_at=cutoff-interval '1 day'
  where id in (select e.id from public.index_issue_events e where e.kind='verified_fixed' order by e.id limit 5);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,
    geo_status,media_approved,first_reported_at,agency_status)
  values(town,'Fixture recent receipt','Litter / public bins','Fixture','published','eligible_verified',true,
    cutoff-interval '3 days','notified') returning id into issue;
  insert into public.index_issue_events(issue_id,kind,occurred_at,recorded_at,source_url,moderator)
  values(issue,'authority_receipt',cutoff-interval '2 days',cutoff-interval '2 days','https://example.invalid/evidence',moderator);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,
    geo_status,media_approved,first_reported_at,agency_status)
  values(town,'Fixture closure without verified delivery','Litter / public bins','Fixture','published','eligible_verified',true,
    cutoff-interval '15 days','closed');
  select * into strict measured from public.index_outcome_components(frame,'fixture-v1',cutoff-interval '90 days',cutoff);
  if measured.mature_receipts<>20 or measured.resolution is distinct from 75::numeric
    or measured.mature_followups<>15 or measured.recurrence is not null
  then raise exception 'Mature verified delivery, repair, and follow-up cohorts did not reconcile'; end if;

  -- CI-22 and CI-23 use the same 30 mature fixes on either side of the 70% coverage gate.
  for i in 1..15 loop
    insert into public.issues(municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values(town,'Follow-up fixture','Litter / public bins','Fixture','published','eligible_verified',true,
      cutoff-interval '60 days') returning id into issue;
    insert into public.index_issue_events(issue_id,kind,occurred_at,recorded_at,source_url,moderator)
    values(issue,'verified_fixed',cutoff-interval '55 days',cutoff-interval '55 days',
      'https://example.invalid/fix',moderator);
    if i<=6 then
      insert into public.index_issue_events(issue_id,kind,occurred_at,recorded_at,source_url,moderator)
      values(issue,'independent_followup',cutoff-interval '30 days',cutoff-interval '30 days',
        'https://example.invalid/followup',moderator);
    end if;
    if i<=3 then
      insert into public.index_issue_events(issue_id,kind,occurred_at,recorded_at,source_url,moderator,severity,unit_id)
      values(issue,'verified_reopened',cutoff-interval '31 days',cutoff-interval '31 days',
        'https://example.invalid/reopened',moderator,'low',unit);
    end if;
  end loop;
  select * into strict measured from public.index_outcome_components(frame,'fixture-v1',cutoff-interval '90 days',cutoff);
  if measured.mature_followups<>30 or measured.adequate_followups<>21
    or measured.recurrence is distinct from (1800::numeric/21)
  then raise exception 'Expected 18 durable fixes among 21 adequate follow-ups on 30 cases'; end if;
  update public.index_issue_events set invalidated_at=cutoff-interval '1 day'
    where id=(select f.id from public.index_issue_events f where f.source_url='https://example.invalid/followup'
      and not exists(select from public.index_issue_events r where r.issue_id=f.issue_id and r.kind='verified_reopened')
      order by f.id limit 1);
  select * into strict measured from public.index_outcome_components(frame,'fixture-v1',cutoff-interval '90 days',cutoff);
  if measured.mature_followups<>30 or measured.adequate_followups<>20 or measured.recurrence is not null
  then raise exception '20 of 30 follow-ups must suppress the recurrence component'; end if;

  -- CI-19: reopening one of the 15 timely fixes before its deadline removes that success.
  select e.issue_id into strict issue from public.index_issue_events e
  where e.kind='verified_fixed' and e.invalidated_at is null and exists(
    select from public.index_issue_events r where r.kind='authority_receipt' and r.issue_id=e.issue_id)
  order by e.id limit 1;
  insert into public.index_issue_events(issue_id,unit_id,kind,severity,occurred_at,recorded_at,source_url,moderator)
  values(issue,unit,'verified_reopened','high',cutoff-interval '54 days',cutoff-interval '54 days',
    'https://example.invalid/reopen-before-deadline',moderator);
  select * into strict measured from public.index_outcome_components(frame,'fixture-v1',cutoff-interval '90 days',cutoff);
  if measured.mature_receipts<>20 or measured.resolution is distinct from 70::numeric
  then raise exception 'CI-19: a superseded repair was counted as timely'; end if;
  update public.index_issue_events set invalidated_at=cutoff-interval '1 day'
  where source_url='https://example.invalid/reopen-before-deadline';

  -- CI-20/21: every sampled unit has a reviewed clear observation and a ten-day-old verified high concern.
  for unit in select id from public.index_sampling_units where frame_id=frame loop
    insert into public.issues(municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values(town,'Severity fixture','Litter / public bins','Fixture','published','eligible_verified',true,
      cutoff-interval '11 days') returning id into issue;
    insert into public.index_issue_events(issue_id,unit_id,kind,severity,occurred_at,recorded_at,source_url,moderator)
    values(issue,unit,'verified_open','high',cutoff-interval '10 days 2 hours',cutoff-interval '10 days 2 hours',
      'https://example.invalid/severity',moderator);
  end loop;
  select * into strict measured from public.index_outcome_components(frame,'fixture-v1',cutoff-interval '90 days',cutoff);
  if measured.severity is distinct from 43.75::numeric
  then raise exception 'CI-20/21: clear observations must preserve verified burden of 0.5625'; end if;

  -- CI-09 and CI-26: shared statewide rank without mixing a different method.
  perform public.approve_index_method('other-fixture-v1','different-fixture','https://example.invalid/method',
    'Deliberately non-comparable fixture',true,
    '[{"category":"Litter / public bins","calendar_days":9,"target_type":"common_benchmark","source_url":"https://example.invalid/target"}]');
  for comparison_town in select id from public.municipalities where id<>town order by id limit 4 loop
    fixture_index:=fixture_index+1;
    insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,
      license,scope,protocol,approved_by,approved_at)
    values(comparison_town,'comparison-fixture',
      case when fixture_index=4 then 'different-fixture' else 'fixture' end,
      'https://example.invalid/inventory',window_end-89,'Fixture','Fixture','Fixture',moderator,cutoff-interval '89 days')
    returning id into comparison_frame;
    fixture_score:=case when fixture_index=3 then 89 when fixture_index=4 then 99 else 92 end;
    insert into public.index_condition_snapshots(frame_id,method_version,window_end,published_by,
      status,score,components,effective_observations,covered_units,eligible_units,input_digest)
    values(comparison_frame, case when fixture_index=4 then 'other-fixture-v1' else 'fixture-v1' end,
      window_end+case when fixture_index=4 then 0 else 1 end,moderator,'RANKED',fixture_score,
      '{}'::jsonb,100,100,100,comparison_frame::text);
  end loop;
  if (select array_agg(r.rank order by r.score desc,r.town) from public.public_index_condition_rankings() r)
    is distinct from array[1::bigint,1::bigint,3::bigint]
    or exists(select 1 from public.public_index_condition_rankings() where method_version<>'fixture-v1')
  then raise exception 'Tied scores must share competition rank and incomparable methods must not mix'; end if;
end;
$$;
rollback;
