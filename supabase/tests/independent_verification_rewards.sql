begin;
do $$
declare
  reviewer uuid := gen_random_uuid();
  reporter uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  town uuid;
  issue uuid;
  issue_public uuid;
  confirmation uuid;
  fix uuid;
  recurrence uuid;
  follower uuid := gen_random_uuid();
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(reviewer,'check-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(reporter),(member),(follower);
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',reviewer,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',reviewer);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,
    geo_status,media_approved,first_reported_at)
  values(town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,now())
  returning id,public_id into issue,issue_public;
  insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,status,
    idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
  values(gen_random_uuid(),reporter,issue,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
    'Fixture','Litter / public bins','accepted',gen_random_uuid(),reporter::text,'fixture/photo','image/png',1);
  begin
    perform public.submit_independent_check(issue_public,reporter,true);
    raise exception 'Reporter was allowed to verify their own issue';
  exception when insufficient_privilege then null;
  end;

  confirmation:=public.submit_independent_check(issue_public,member,false);
  begin
    perform public.submit_independent_check(issue_public,member,false);
    raise exception 'A repeated confirmation in the same phase was accepted';
  exception when unique_violation then null;
  end;
  perform public.review_independent_check(confirmation,'accepted','Fixture','https://example.invalid/evidence');
  fix:=public.submit_independent_check_with_photo(issue_public,member,true,'Private evidence fixture',gen_random_uuid());
  if not public.can_review_verification_photo(fix) or not exists(select from public.verification_review_queue_with_evidence()
    where id=fix and has_photo) or has_column_privilege('authenticated','public.community_checks','private_photo_id','select')
  then raise exception 'Private photo should be discoverable only in the moderator queue'; end if;
  perform public.review_independent_check(fix,'accepted','Fixture','https://example.invalid/evidence');
  perform public.review_independent_check(fix,'accepted','Repeated decision','https://example.invalid/evidence');
  if (select sum(amount) from public.verification_points_ledger where beneficiary=member) is distinct from 20::bigint
    or not exists(select 1 from public.issues where id=issue and maintenance_status='verified_fixed')
    or (select count(*) from public.index_issue_events where issue_id=issue and kind='verified_fixed')<>1
  then raise exception 'Accepted confirmation and fix must award 5 and 15 points and record the fix once'; end if;

  insert into public.member_issue_follows(member_id,issue_id) values(follower,issue);
  recurrence:=public.submit_independent_check_with_note(issue_public,member,false,'The issue is present again.');
  if not exists(select from public.verification_review_queue_with_notes()
    where id=recurrence and reopening and note='The issue is present again.') then
    raise exception 'Private reopening note missing from moderator queue';
  end if;
  perform public.review_independent_check(recurrence,'accepted','Fixture','https://example.invalid/evidence');
  perform public.review_independent_check(recurrence,'accepted','Replay','https://example.invalid/evidence');
  if not exists(select from public.issues where id=issue and maintenance_status='reopened' and reopened_at is not null)
    or (select count(*) from public.member_notifications where user_id=follower and event_type='independent_reopen_verified')<>1
  then raise exception 'Reviewed recurrence must reopen and notify each follower once'; end if;
  perform public.review_independent_check(recurrence,'rejected','Fixture reversal');

  perform public.review_independent_check(fix,'rejected','Fixture reversal');
  perform public.review_independent_check(fix,'rejected','Repeated decision');
  if (select sum(amount) from public.verification_points_ledger where beneficiary=member) is distinct from 5::bigint
    or not exists(select 1 from public.issues where id=issue and maintenance_status='open' and verified_fixed_at is null)
    or not exists(select 1 from public.index_issue_events where originating_check=fix and invalidated_at is not null) then
    raise exception 'Verification reversal must deduct the original reward once';
  end if;
end;
$$;
rollback;
