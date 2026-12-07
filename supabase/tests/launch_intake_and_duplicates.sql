begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  session_id uuid:=gen_random_uuid();
  first_report uuid:=gen_random_uuid();
  second_report uuid:=gen_random_uuid();
  first_case uuid;
  second_case uuid;
  guest_check uuid;
  recurrence uuid;
  owner_counts jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'launch-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member);
  insert into auth.sessions(id,user_id) values(session_id,moderator);
  insert into public.submissions(id,user_id,point,place_label,category,note,idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
  select fixture.id,member,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),'Fixture location',
    'broken_bench','Fixture only',gen_random_uuid(),gen_random_uuid()::text,fixture.id::text,'image/png',256
  from (values(first_report),(second_report)) fixture(id);
  perform public.finalize_submission(first_report);
  perform public.finalize_submission(first_report);
  perform public.finalize_submission(second_report);
  if (select count(*) from public.media where submission_id=first_report)<>1 then
    raise exception 'Finalization retries duplicated the media row';
  end if;
  if exists(select from public.submissions where id=first_report and issue_id is not null) then
    raise exception 'Pending intake created a published issue';
  end if;

  perform set_config('request.jwt.claim.sub',member::text,true);
  if public.can_review_report_rewards() then raise exception 'Regular member became a moderator'; end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2','session_id',session_id,
    'amr',jsonb_build_array(jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  if not public.can_review_pending_report(first_report) then raise exception 'Moderator cannot review pending report'; end if;
  perform public.moderate_pending_report(first_report,moderator,true,'Verified fixture','https://example.invalid/authority',null);
  perform public.moderate_pending_report(second_report,moderator,true,'Verified fixture','https://example.invalid/authority',null);
  select i.public_id into strict first_case from public.issues i join public.submissions s on s.issue_id=i.id where s.id=first_report;
  select i.public_id into strict second_case from public.issues i join public.submissions s on s.issue_id=i.id where s.id=second_report;
  perform public.review_issue_duplicate(second_case,first_case,'Same fixture issue');
  if not exists(select from public.issues where public_id=second_case and publication_status='private') then
    raise exception 'Merged duplicate is still published';
  end if;
  perform public.review_issue_duplicate(second_case,null,'Restore separate fixture');
  if not exists(select from public.issues where public_id=second_case and publication_status='published') then
    raise exception 'Restored duplicate did not return to the public record';
  end if;

  guest_check:=public.submit_release_check(first_case,null,repeat('a',64),true,'Guest resolution evidence',null);
  if not exists(select from public.verification_review_queue() where id=guest_check and state='pending') then
    raise exception 'Guest evidence did not reach the moderator';
  end if;
  perform public.review_independent_check(guest_check,'accepted','Independent fixture evidence','https://example.invalid/fix');
  if not exists(select from public.issues where public_id=first_case and maintenance_status='verified_fixed')
    or exists(select from public.verification_points_ledger where check_id=guest_check) then
    raise exception 'Guest verification failed to close the issue or issued legacy points';
  end if;
  recurrence:=public.submit_release_check(first_case,null,repeat('a',64),false,'It returned',null);
  perform public.review_independent_check(recurrence,'accepted','Independent recurrence','https://example.invalid/reopen');
  if not exists(select from public.issues where public_id=first_case and maintenance_status='reopened') then
    raise exception 'Verified guest recurrence did not reopen the issue';
  end if;

  perform set_config('request.jwt.claim.sub',member::text,true);
  owner_counts:=public.my_footprint();
  if (owner_counts->>'reports')::integer<>2 or not ((owner_counts->'milestones') ? 'First Spot') then
    raise exception 'Footprint did not count verified canonical reports';
  end if;
  perform public.my_footprint();
  if (select count(*) from public.community_achievement_awards where user_id=member and version=2)<>1 then
    raise exception 'Repeated reads duplicated milestone awards';
  end if;
end $$;
rollback;
