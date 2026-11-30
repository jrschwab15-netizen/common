begin;
do $$
declare
  reviewer uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  another uuid := gen_random_uuid();
  town uuid;
  frame uuid;
  unit uuid;
  assessment uuid;
  local_day date := (now() at time zone 'America/New_York')::date;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(reviewer,'assessment-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member),(another);
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',reviewer,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',reviewer);

  insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,
    license,scope,protocol,approved_by)
  values(town,'fixture-reward','fixture','https://example.invalid/inventory',local_day,'Fixture','Fixture','Fixture',reviewer)
  returning id into frame;
  insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,responsibility_source,
    accessibility_applicable,scheduled_start,scheduled_end)
  values(frame,'fixture','Fixture park','park','Fixture area','https://example.invalid/responsibility',
    true,local_day,local_day+1)
  returning id into unit;
  insert into public.public_space_assessments(idempotency_key,municipality_id,place_name,place_type,
    cleanliness,maintenance,access,receipt_hash,sampling_unit_id)
  values(gen_random_uuid(),town,'Fixture park','park','clear','clear','clear','fixture-receipt',unit)
  returning id into assessment;

  perform public.review_space_assessment(assessment,'accepted','Fixture review');
  if exists(select 1 from public.assessment_points_ledger where assessment_id=assessment) then
    raise exception 'Unclaimed assessment earned points';
  end if;
  perform public.claim_space_assessment(assessment,'fixture-receipt',member);
  perform public.claim_space_assessment(assessment,'fixture-receipt',member);
  begin
    perform public.claim_space_assessment(assessment,'fixture-receipt',another);
    raise exception 'A claimed assessment changed account';
  exception when insufficient_privilege then null;
  end;
  if (select sum(amount) from public.assessment_points_ledger where assessment_id=assessment) is distinct from 20::bigint then
    raise exception 'First eligible assessment must earn 20 points once';
  end if;

  perform public.review_space_assessment(assessment,'rejected','Fixture reversal');
  perform public.review_space_assessment(assessment,'rejected','Fixture retry');
  if (select sum(amount) from public.assessment_points_ledger where assessment_id=assessment) is distinct from 0::bigint
    or (select count(*) from public.assessment_points_ledger where assessment_id=assessment)<>2 then
    raise exception 'Assessment reversal must add exactly one compensating record';
  end if;
end;
$$;
rollback;
