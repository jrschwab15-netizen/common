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
  window_end date := (now() at time zone 'America/New_York')::date;
  cutoff timestamptz := window_end::timestamp at time zone 'America/New_York';
  record_snapshot uuid;
  result jsonb;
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
    values(frame,i::text,'Fixture '||i,'park',(i%3)::text,'https://example.invalid/responsibility',true,window_end-90,window_end)
    returning id into unit;
    insert into public.public_space_assessments(idempotency_key,user_id,municipality_id,place_name,place_type,
      cleanliness,maintenance,access,receipt_hash,sampling_unit_id,created_at,review_state)
    values(gen_random_uuid(),contributors[(i-1)%10+1],town,'Fixture','park','clear','clear','clear',
      gen_random_uuid()::text,unit,cutoff-interval '2 days','accepted') returning id into observation;
    insert into public.admin_audit_log(actor,action,object_id,reason,detail,created_at)
    values(moderator,'review_space_assessment',observation,'Fixture','{"decision":"accepted"}',cutoff-interval '1 day');
  end loop;

  record_snapshot:=public.publish_index_condition_snapshot(frame,'fixture-v1',window_end);
  if not exists(select 1 from public.index_condition_snapshots where id=record_snapshot
      and status='PARTIAL_DATA' and score is null) then
    raise exception 'Observation coverage alone must not produce an index score';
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
end;
$$;
rollback;
