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
  insert into auth.users (id) values (moderator), (member);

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

  perform public.approve_report_reward(first_report, moderator, 'Fixture');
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
  perform public.reverse_report_reward(first_report, moderator, 'Fixture reversal');
  perform public.reverse_report_reward(first_report, moderator, 'Fixture reversal replay');
  if (select sum(amount) from public.report_points_ledger where beneficiary = member) is distinct from 10::bigint then
    raise exception 'Reversal must subtract the first award exactly once';
  end if;

  perform public.approve_report_reward(third_report, moderator, 'Fixture');
  perform public.reverse_report_reward(third_report, moderator, 'Fixture invalidated before claim');
  perform public.claim_submission(third_report, third_report::text, member);
  if exists (select 1 from public.report_points_ledger where submission_id = third_report) then
    raise exception 'Invalidated guest report received points on claim';
  end if;
end;
$$;
rollback;
