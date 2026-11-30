-- Run in a disposable database with points migrations applied.
begin;
do $$
declare
  moderator uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  town uuid;
  first_issue uuid;
  second_issue uuid;
  third_issue uuid;
  first_report uuid := gen_random_uuid();
  second_report uuid := gen_random_uuid();
  third_report uuid := gen_random_uuid();
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users (id,email,email_confirmed_at,raw_app_meta_data) values
    (moderator,'reward-reviewer@example.invalid',now(), '{"report_reward_moderator":true}'), (member,null,null,'{}');

  insert into public.issues (municipality_id, title, category, public_location,
    publication_status, geo_status, media_approved, first_reported_at)
  values (town, 'Fixture', 'Litter / public bins', 'Fixture', 'published', 'eligible_verified', true, now())
  returning id into first_issue;
  insert into public.issues (municipality_id, title, category, public_location,
    publication_status, geo_status, media_approved, first_reported_at)
  values (town, 'Fixture', 'Litter / public bins', 'Fixture', 'published', 'eligible_verified', true, now())
  returning id into second_issue;
  insert into public.issues (municipality_id, title, category, public_location,
    publication_status, geo_status, media_approved, first_reported_at)
  values (town, 'Fixture', 'Litter / public bins', 'Fixture', 'published', 'eligible_verified', true, now())
  returning id into third_issue;

  insert into public.submissions (id, user_id, issue_id, municipality_id, point, place_label,
    category, status, idempotency_key, claim_hash, photo_path, photo_mime, photo_bytes)
  values
    (first_report, null, first_issue, town, extensions.st_setsrid(extensions.st_makepoint(-71, 42),4326), 'Fixture', 'Litter / public bins', 'accepted', gen_random_uuid(), first_report::text, 'fixture/first', 'image/png', 1),
    (second_report, member, second_issue, town, extensions.st_setsrid(extensions.st_makepoint(-71, 42),4326), 'Fixture', 'Litter / public bins', 'accepted', gen_random_uuid(), second_report::text, 'fixture/second', 'image/png', 1),
    (third_report, null, third_issue, town, extensions.st_setsrid(extensions.st_makepoint(-71, 42),4326), 'Fixture', 'Litter / public bins', 'accepted', gen_random_uuid(), third_report::text, 'fixture/third', 'image/png', 1);

  update public.issues set geo_status = 'reported_unverified', media_approved = false
  where id = first_issue;
  insert into public.media (submission_id, issue_id, original_path, derivative_path, privacy_status)
  values (first_report, first_issue, 'fixture/first', 'fixture/approved-first', 'approved');

  perform set_config('request.jwt.claim.sub', member::text, true);
  begin
    perform public.report_reward_review_queue();
    raise exception 'Ordinary member can read review queue';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.moderate_report_reward(first_report, 'approve', 'Fixture', 'https://example.invalid/responsibility');
    raise exception 'Ordinary member can approve a report';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', moderator::text, true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  if not exists (select 1 from public.report_reward_review_queue() where submission_id = first_report and review_state = 'pending') then
    raise exception 'Review queue is missing the published guest report';
  end if;
  perform public.moderate_report_reward(first_report, 'approve', 'Fixture', 'https://example.invalid/responsibility');
  perform public.moderate_report_reward(first_report, 'approve', 'Fixture replay', 'https://example.invalid/responsibility');
  if (select count(*) from public.geo_decisions where submission_id = first_report and reviewer_id = moderator) <> 1 then
    raise exception 'Review must record maintenance evidence exactly once';
  end if;
  if exists (select 1 from public.report_points_ledger where submission_id = first_report) then
    raise exception 'Guest was awarded points before claim';
  end if;
  perform public.claim_submission(first_report, first_report::text, member);
  perform public.claim_submission(first_report, first_report::text, member);
  perform public.approve_report_reward(first_report, moderator, 'Fixture replay');
  perform public.approve_report_reward(second_report, moderator, 'Fixture');
  if (select sum(amount) from public.report_points_ledger where beneficiary = member) is distinct from 35::bigint then
    raise exception 'First and subsequent awards must total 35 points';
  end if;
  perform public.moderate_report_reward(first_report, 'revoke', 'Fixture reversal');
  perform public.reverse_report_reward(first_report, moderator, 'Fixture reversal replay');
  if (select sum(amount) from public.report_points_ledger where beneficiary = member) is distinct from 10::bigint then
    raise exception 'Reversal must subtract the first award exactly once';
  end if;

  perform public.revise_report_reward(first_report,true,'Corrected fixture evidence');
  perform public.revise_report_reward(first_report,true,'Replay');
  if (select count(*) from public.report_reward_revisions where submission_id=first_report)<>1
    or not exists(select 1 from public.report_reward_revision_queue()
      where submission_id=first_report and review_state='reinstated')
    or not exists(select 1 from public.community_contribution_events
      where source_id=first_report and kind='report' and active and amount=25)
  then raise exception 'Reinstatement must restore the original award once'; end if;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 35::bigint then
    raise exception 'Reinstatement must restore the original 25 points';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform public.revise_report_reward(first_report,false,'Fixture review withdrawn');
  perform public.revise_report_reward(first_report,false,'Replay');
  if (select count(*) from public.report_reward_revisions where submission_id=first_report)<>2
    or exists(select 1 from public.community_contribution_events
      where source_id=first_report and kind='report' and active)
  then raise exception 'A later reversal must preserve audit history and suppress the original contribution'; end if;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 10::bigint then
    raise exception 'A later reversal must deduct the reinstated reward exactly once';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);

  perform public.moderate_report_reward(third_report, 'deny', 'Duplicate fixture');
  perform public.moderate_report_reward(third_report, 'deny', 'Repeated denial');
  if not exists (select 1 from public.report_reward_review_queue()
                  where submission_id = third_report and review_state = 'denied' and decision_reason = 'Duplicate fixture') then
    raise exception 'Denied reports must retain the original decision reason';
  end if;
  if (select count(*) from public.admin_audit_log where object_id = third_report and action = 'deny_report_reward') <> 1 then
    raise exception 'Denial must be audited exactly once';
  end if;
  perform public.claim_submission(third_report, third_report::text, member);
  if exists (select 1 from public.report_points_ledger where submission_id = third_report) then
    raise exception 'Denied guest report received points on claim';
  end if;
end;
$$;
rollback;
