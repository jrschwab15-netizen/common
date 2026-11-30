begin;
do $$
declare
  town uuid;
  moderator uuid := gen_random_uuid();
  member uuid;
  first_member uuid;
  issue uuid;
  report uuid;
  last_report uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id) values (moderator);
  for i in 1..10 loop
    member := gen_random_uuid();
    report := gen_random_uuid();
    insert into auth.users(id) values (member);
    insert into public.issues (municipality_id, title, category, public_location,
      publication_status, geo_status, media_approved, first_reported_at)
    values (town, 'Fixture', 'Litter / public bins', 'Fixture', 'published', 'eligible_verified', true, now())
    returning id into issue;
    insert into public.submissions (id, user_id, issue_id, municipality_id, point, place_label,
      category, status, idempotency_key, claim_hash, photo_path, photo_mime, photo_bytes)
    values (report, member, issue, town, extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
      'Fixture', 'Litter / public bins', 'accepted', gen_random_uuid(), report::text, 'fixture/photo', 'image/png', 1);
    if i = 1 then first_member := member; end if;
    if i = 10 then last_report := report; end if;
    perform public.approve_report_reward(report, moderator, 'Fixture');
    if i = 9 and exists (select 1 from public.reviewed_report_participation()) then
      raise exception 'Participation rank exposed a nine-person cohort';
    end if;
  end loop;
  if not exists (select 1 from public.reviewed_report_participation()
                where rank = 1 and contributors = 10 and contributions = 10) then
    raise exception 'Expected ten eligible contributors and ten actions';
  end if;

  perform set_config('request.jwt.claim.sub', first_member::text, true);
  if (select count(*) from public.my_report_points_activity()) <> 1
    or not exists (select 1 from public.my_reviewed_report_achievements() where achievement = 'First Report') then
    raise exception 'Unexpected private activity or first-report achievement';
  end if;

  perform public.reverse_report_reward(last_report, moderator, 'Fixture reversal');
  if exists (select 1 from public.reviewed_report_participation()) then
    raise exception 'Reversed contribution still qualified a town for publication';
  end if;
end;
$$;
rollback;
