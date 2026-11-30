begin;
do $$
declare
  town uuid;
  member uuid;
  first_member uuid;
  moderator uuid := gen_random_uuid();
  issue uuid;
  report uuid;
  first_report uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id) values (moderator);
  for i in 1..10 loop
    member := gen_random_uuid();
    report := gen_random_uuid();
    insert into auth.users(id) values (member);
    insert into public.issues (municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values (town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,now())
    returning id into issue;
    insert into public.submissions (id,user_id,issue_id,municipality_id,point,place_label,category,status,
      idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
    values (report,member,issue,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
      'Fixture','Litter / public bins','accepted',gen_random_uuid(),report::text,'fixture/photo','image/png',1);
    perform set_config('request.jwt.claim.sub', member::text, true);
    perform public.set_member_community_preferences(true, i <> 10);
    perform public.approve_report_reward(report, moderator, 'Fixture');
    if i = 1 then first_member := member; first_report := report; end if;
    if i = 9 and exists (select 1 from public.individual_report_leaderboard('lifetime')) then
      raise exception 'Leaderboard exposed nine members';
    end if;
  end loop;

  if (select count(*) from public.individual_report_leaderboard('month') where rank=1 and points=25 and cohort_size=10) <> 10 then
    raise exception 'Monthly leaderboard must publish all ten tied participants';
  end if;
  if exists (select 1 from public.member_notifications where user_id=member) then
    raise exception 'Notifications ignored an opt-out';
  end if;
  perform public.approve_report_reward(first_report, moderator, 'Fixture retry');
  if (select count(*) from public.member_notifications where user_id=first_member) <> 2 then
    raise exception 'Expected exactly one approval and one points notification';
  end if;
  perform public.reverse_report_reward(first_report, moderator, 'Fixture reversal');
  perform public.reverse_report_reward(first_report, moderator, 'Fixture replay');
  if (select count(*) from public.member_notifications where user_id=first_member and event_type='points_reversed') <> 1 then
    raise exception 'Expected exactly one reversal notification';
  end if;
  if exists (select 1 from public.individual_report_leaderboard('lifetime')) then
    raise exception 'Reversal should drop the eligible cohort below ten';
  end if;
  if has_table_privilege('anon','public.member_notifications','select')
    or has_table_privilege('authenticated','public.member_notifications','insert') then
    raise exception 'Notification permissions exceed their expected scope';
  end if;
end;
$$;
rollback;
