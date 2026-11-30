begin;
do $$
declare
  town uuid;
  moderator uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  report uuid;
  issue uuid;
  occurrence date := date_trunc('week',now() at time zone 'America/New_York')::date;
  joined_at timestamptz := (occurrence::timestamp at time zone 'America/New_York') + interval '1 hour';
  last_report uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id) values (moderator),(member);
  begin
    perform public.schedule_challenge_template(occurrence,'Winter Ready',town);
    raise exception 'Anonymous caller scheduled a challenge';
  exception when insufficient_privilege then null;
  end;
  insert into public.community_challenge_weeks(week_start,title,municipality_id)
    values (occurrence,'Winter Ready',town);
  perform set_config('request.jwt.claim.sub',member::text,true);
  perform public.join_community_challenge(occurrence);
  perform public.join_community_challenge(occurrence);
  if (select count(*) from public.community_challenge_memberships where user_id=member) <> 1 then
    raise exception 'Challenge join must be idempotent';
  end if;
  update public.community_challenge_memberships m
  set joined_at=(occurrence::timestamp at time zone 'America/New_York') + interval '1 hour'
  where m.user_id=member and m.week_start=occurrence;
  for i in -1..3 loop
    report:=gen_random_uuid();
    insert into public.issues (municipality_id,title,category,public_location,
      publication_status,geo_status,media_approved,first_reported_at)
    values (case when i=-1 then (select id from public.municipalities where id<>town limit 1) else town end,
      'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,joined_at)
    returning id into issue;
    insert into public.submissions (id,user_id,issue_id,municipality_id,point,place_label,category,status,
      idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes,created_at)
    values (report,member,issue,(select municipality_id from public.issues where id=issue),extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
      'Fixture','Litter / public bins','accepted',gen_random_uuid(),report::text,'fixture/photo','image/png',1,
      joined_at + (case when i=-1 then 1 else i-1 end)*interval '1 minute');
    perform public.approve_report_reward(report,moderator,'Fixture');
    if i<3 and exists (select 1 from public.community_challenge_points where user_id=member) then
      raise exception 'Pre-join report counted toward completion';
    end if;
    if i=3 then last_report:=report; end if;
  end loop;
  if not exists (select 1 from public.current_community_challenge() where progress=3 and completed)
    or (select lifetime from public.my_report_points()) is distinct from 115::bigint
  then raise exception 'Three qualifying reports should trigger a 50-point bonus'; end if;
  perform public.approve_report_reward(last_report,moderator,'Replayed decision');
  if (select count(*) from public.member_notifications where user_id=member and event_type='challenge_completed')<>1 then
    raise exception 'Challenge completion notification must be emitted once';
  end if;

  perform public.reverse_report_reward(last_report,moderator,'Fixture reversal');
  if not exists (select 1 from public.current_community_challenge() where progress=2 and not completed)
    or (select lifetime from public.my_report_points()) is distinct from 55::bigint
  then raise exception 'Reversal must remove the report and challenge points'; end if;
end;
$$;
rollback;
