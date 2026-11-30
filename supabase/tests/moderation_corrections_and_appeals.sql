begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  stranger uuid:=gen_random_uuid();
  town uuid;
  source uuid;
  canonical uuid;
  source_public uuid;
  canonical_public uuid;
  submission uuid:=gen_random_uuid();
  correction uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'correction-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member),(stranger);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,geo_status,media_approved,first_reported_at)
  values(town,'Fixture duplicate','Litter / public bins','Fixture','published','eligible_verified',true,now())
  returning id,public_id into source,source_public;
  insert into public.issues(municipality_id,title,category,public_location,publication_status,geo_status,media_approved,first_reported_at)
  values(town,'Fixture canonical','Litter / public bins','Fixture','published','eligible_verified',true,now())
  returning id,public_id into canonical,canonical_public;
  insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,status,
    idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
  values(submission,member,source,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
    'Fixture','Litter / public bins','accepted',gen_random_uuid(),submission::text,'fixture/photo','image/png',1);
  perform set_config('request.jwt.claim.sub',stranger::text,true);
  begin
    perform public.request_report_correction(submission,'Fixture');
    raise exception 'Non-owner submitted a correction';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',member::text,true);
  perform public.request_report_correction(submission,'Fixture');
  perform public.request_report_correction(submission,'Duplicate fixture request');
  perform public.set_issue_follow(source_public,true);
  if (select count(*) from public.my_report_corrections(submission))<>1 then
    raise exception 'Expected an idempotent owner correction request';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  select id into strict correction from public.report_correction_queue();
  perform public.decide_report_correction(correction,'accepted','Confirmed duplicate');
  perform public.approve_report_reward(submission,moderator,'Fixture');
  perform public.merge_duplicate_issue(source_public,canonical_public,'Confirmed duplicate');
  perform public.merge_duplicate_issue(source_public,canonical_public,'Replay');
  if public.public_issue_merge_target(source_public) is distinct from canonical_public
    or (select sum(amount) from public.report_points_ledger where submission_id=submission) is distinct from 0::bigint
    or not exists(select 1 from public.submissions where id=submission and issue_id=source)
  then raise exception 'Merge must retain history, redirect the public case, and reverse duplicate points'; end if;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if not public.is_following_issue(canonical_public) or not exists(
    select 1 from public.my_report_corrections(submission) where decision='accepted'
  ) then raise exception 'Member follow or decision history was lost'; end if;
end;
$$;
rollback;
