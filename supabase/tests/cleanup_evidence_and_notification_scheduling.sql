begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  town uuid;
  place uuid;
  cleanup uuid;
  first_cleanup uuid;
  notice_time timestamptz;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'cleanup-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member);
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  insert into public.verified_public_places(municipality_id,source_key,name,place_type,latitude,longitude,
    official_source,source_version,reviewed_by)
  values(town,'cleanup-fixture','Fixture park','park',42,-71,'https://example.invalid/inventory','v1',moderator)
  returning id into place;
  insert into public.member_community_preferences(user_id,daily_digest) values(member,true);
  for i in 1..3 loop
    insert into public.cleanup_submissions(member_id,place_id,idempotency_key,before_mime,after_mime,
      before_bytes,after_bytes,state,evidence_hash)
    values(member,place,gen_random_uuid(),'image/png','image/png',20,20,'pending','fixture-'||i)
    returning id into cleanup;
    if i=1 then first_cleanup:=cleanup; end if;
    if not public.can_review_cleanup_evidence(cleanup) then raise exception 'MFA reviewer cannot load evidence'; end if;
    perform public.review_cleanup_submission(cleanup,'accepted','Fixture');
  end loop;
  if (select sum(amount) from public.cleanup_points_ledger where member_id=member) is distinct from 50::bigint
  then raise exception 'Third cleanup must be accepted without exceeding the cap'; end if;
  perform public.review_cleanup_submission(first_cleanup,'declined','Fixture reversal');
  if (select sum(amount) from public.cleanup_points_ledger where member_id=member) is distinct from 25::bigint
  then raise exception 'Cleanup reversal must deduct the original points'; end if;
  select min(deliver_after) into notice_time from public.member_notifications where user_id=member;
  if notice_time is distinct from ((((now() at time zone 'America/New_York')::date+1)+time '08:00') at time zone 'America/New_York')
  then raise exception 'Digest notification was not scheduled for the next local morning'; end if;

  perform set_config('request.jwt.claim.sub',member::text,true);
  if public.can_review_cleanup_evidence(cleanup)
    or (select lifetime from public.my_report_points()) is distinct from 25::bigint
  then raise exception 'Member visibility or balance is incorrect'; end if;
end;
$$;
rollback;
