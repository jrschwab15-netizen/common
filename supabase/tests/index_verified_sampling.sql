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
