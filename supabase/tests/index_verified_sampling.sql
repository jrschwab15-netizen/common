begin;
do $$
declare
  town uuid;
  frame uuid;
  admin uuid := gen_random_uuid();
  actor uuid;
  observation uuid;
  users uuid[] := array[]::uuid[];
  assessment_unit record;
  unit_inventory jsonb;
  offset_number integer := 0;
  assessment_start timestamptz := now() - interval '90 days';
  assessment_end timestamptz := now() + interval '1 day';
  local_date date := (now() at time zone 'America/New_York')::date;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users (id,email,email_confirmed_at,raw_app_meta_data)
  values (admin,'index-sampling@example.invalid',now(),'{"report_reward_moderator": true}');
  perform set_config('request.jwt.claim.sub', admin::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',admin,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    'amr',jsonb_build_array(jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',admin);
  select jsonb_agg(jsonb_build_object(
    'source_key', i::text, 'name', 'Fixture '||i, 'place_type','park','geographic_stratum', (i%3)::text,
    'responsibility_source','https://example.invalid/responsibility','accessibility_applicable',true,
    'scheduled_start',local_date,'scheduled_end',local_date+1))
  into unit_inventory from generate_series(1,30) i;
  select public.approve_index_sampling_frame(m.slug,'fixture-v1','fixture',
    'https://example.invalid/inventory',local_date,'Fixture license','Fixture scope','Fixture protocol',unit_inventory)
  into strict frame from public.municipalities m where m.id=town;

  for i in 1..10 loop
    actor:=gen_random_uuid();
    insert into auth.users(id) values (actor);
    users:=array_append(users,actor);
  end loop;
  -- CI-03 / CI-12: one member sends 500 reviewed observations in the same unit and bucket.
  with repeated as (
    insert into public.public_space_assessments(idempotency_key,user_id,municipality_id,place_name,
      place_type,cleanliness,maintenance,access,receipt_hash,sampling_unit_id,review_state)
    select gen_random_uuid(),users[1],town,'Repeated fixture','park','clear','clear','clear',
      gen_random_uuid()::text,(select id from public.index_sampling_units where frame_id=frame limit 1),'accepted'
      from generate_series(1,500)
    returning id
  )
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  select admin,'review_space_assessment',id,'Fixture','{"decision":"accepted"}'::jsonb from repeated;
  if (select count(*) from public.index_observation_components(frame,assessment_start,assessment_end)
    where effective_observations=1 and contributors=1 and score is null)<>2
  then raise exception 'CI-03: one contributor inflated the effective sample'; end if;
  delete from public.public_space_assessments where place_name='Repeated fixture';
  for assessment_unit in select id from public.index_sampling_units where frame_id=frame order by source_key loop
    offset_number:=offset_number+1;
    insert into public.public_space_assessments (idempotency_key,user_id,municipality_id,place_name,
      place_type,cleanliness,maintenance,access,receipt_hash,sampling_unit_id,review_state)
    values (gen_random_uuid(),users[(offset_number-1)%10+1],town,'Fixture','park','clear','clear',
      'clear',gen_random_uuid()::text,assessment_unit.id,'accepted') returning id into observation;
    insert into public.admin_audit_log(actor,action,object_id,reason,detail)
    values(admin,'review_space_assessment',observation,'Fixture','{"decision":"accepted"}');
  end loop;
  if (select count(*) from public.index_observation_components(frame,assessment_start,assessment_end)
    where score=100 and effective_observations=30 and contributors=10 and observed_areas=3)<>2
  then raise exception 'Both observation components must pass exactly at the eligibility boundary'; end if;

  -- CI-06: 30 covered units out of 100 are exactly enough.
  insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,
    responsibility_source,accessibility_applicable,scheduled_start,scheduled_end)
  select frame,'extra-'||i,'Fixture','park',(i%3)::text,'https://example.invalid/responsibility',true,
    local_date,local_date+1 from generate_series(1,70) i;
  if (select count(*) from public.index_observation_components(frame,assessment_start,assessment_end)
    where score=100 and covered_units=30 and eligible_units=100)<>2
  then raise exception 'CI-06: exact 30 percent coverage must qualify'; end if;

  -- CI-05: an unobserved required stratum disqualifies both components.
  update public.index_sampling_units set geographic_stratum='unvisited'
    where frame_id=frame and source_key='extra-1';
  if exists(select from public.index_observation_components(frame,assessment_start,assessment_end)
    where score is not null)
  then raise exception 'CI-05: missing stratum received a score'; end if;
  update public.index_sampling_units set geographic_stratum='1' where frame_id=frame and source_key='extra-1';

  -- CI-24: unobserved access reduces only accessibility coverage.
  update public.public_space_assessments set access='unobserved' where id=observation;
  if not exists(select from public.index_observation_components(frame,assessment_start,assessment_end)
    where component='accessibility' and covered_units=29 and score is null)
    or not exists(select from public.index_observation_components(frame,assessment_start,assessment_end)
    where component='condition' and covered_units=30 and score=100)
  then raise exception 'CI-24: accessibility must use its own observed denominator'; end if;
  update public.public_space_assessments set access='clear' where id=observation;

  insert into public.public_space_assessments(idempotency_key,user_id,municipality_id,place_name,
    place_type,cleanliness,maintenance,access,receipt_hash,sampling_unit_id)
  values (gen_random_uuid(),users[1],town,'Fixture','park','concern','clear',
    'concern',gen_random_uuid()::text,assessment_unit.id);
  if (select count(*) from public.index_observation_components(frame,assessment_start,assessment_end)
    where score is null and effective_observations=29)<>2
  then raise exception 'Pending conflict must suppress the unit-window and its coverage'; end if;
end;
$$;
rollback;
