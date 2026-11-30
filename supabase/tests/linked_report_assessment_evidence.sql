begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  town uuid;
  frame uuid;
  unit uuid;
  issue uuid;
  report uuid;
  assessment uuid;
  date_local date:=(now() at time zone 'America/New_York')::date;
  baseline integer;
  delta integer;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'linked-evidence-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);

  insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,
    license,scope,protocol,approved_by)
  values(town,'linked-fixture','fixture','https://example.invalid/inventory',date_local,'Fixture','Fixture','Fixture',moderator)
  returning id into frame;

  for i in 1..2 loop
    baseline:=case when i=1 then 25 else 10 end;
    insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,responsibility_source,
      accessibility_applicable,scheduled_start,scheduled_end)
    values(frame,i::text,'Fixture park','park','Fixture','https://example.invalid/ownership',true,date_local,date_local+1)
    returning id into unit;
    insert into public.issues(municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values(town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,now())
    returning id into issue;
    report:=gen_random_uuid();
    insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,status,
      idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
    values(report,member,issue,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
      'Fixture','Litter / public bins','accepted',gen_random_uuid(),report::text,'fixture/photo','image/png',1);
    insert into public.public_space_assessments(idempotency_key,user_id,municipality_id,place_name,place_type,
      cleanliness,maintenance,access,receipt_hash,sampling_unit_id,linked_issue_id)
    values(gen_random_uuid(),member,town,'Fixture park','park','concern','clear','clear',
      gen_random_uuid()::text,unit,issue) returning id into assessment;

    perform public.review_space_assessment(assessment,'accepted','Shared evidence fixture');
    if exists(select 1 from public.assessment_points_ledger where assessment_id=assessment) then
      raise exception 'Linked assessment must wait for the canonical report decision';
    end if;
    perform public.approve_report_reward(report,moderator,'Fixture');
    perform public.review_space_assessment(assessment,'accepted','Repeated decision');
    select amount into strict delta from public.assessment_points_ledger where assessment_id=assessment;
    if delta<>(case when i=1 then 0 else 10 end)
      or not exists(select 1 from public.community_contribution_events where source_id=report and active and amount=baseline+delta)
      or exists(select 1 from public.community_contribution_events where source_id=assessment)
    then raise exception 'Linked evidence must have one 25-point first award or one 20-point upgrade'; end if;
  end loop;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 45::bigint then
    raise exception 'Linked report evidence must total 25 plus 20 points';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform public.reverse_report_reward(report,moderator,'Invalidated shared evidence');
  perform set_config('request.jwt.claim.sub',member::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 25::bigint then
    raise exception 'Invalidating shared evidence must reverse both entries';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform public.revise_report_reward(report,true,'Restored complete shared evidence');
  perform set_config('request.jwt.claim.sub',member::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 45::bigint then
    raise exception 'Reinstatement must restore the single 20-point linked award';
  end if;
end;
$$;
rollback;
