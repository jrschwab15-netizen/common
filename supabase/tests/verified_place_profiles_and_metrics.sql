begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  town_slug text;
  place uuid;
  frame uuid;
  unit uuid;
  assessment uuid;
  today date := (now() at time zone 'America/New_York')::date;
begin
  select slug into strict town_slug from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'place-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member);
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  place:=public.approve_verified_place(town_slug,'fixture','Public Fixture Park','park',42,-71,
    'https://example.invalid/inventory','v1');
  if public.approve_verified_place(town_slug,'fixture','Public Fixture Park','park',42,-71,
    'https://example.invalid/inventory','v2') is distinct from place then
    raise exception 'Source updates must preserve the stable place profile ID';
  end if;
  if not exists(select 1 from public.verified_place_profile(place) where source_version='v2' and observations=0) then
    raise exception 'Expected a sourced public place profile with an honest zero observation count';
  end if;
  if not exists(select 1 from public.admin_community_metrics() where metric='return_day_7' and denominator=0) then
    raise exception 'Unavailable retention cohort must keep its zero denominator';
  end if;

  perform set_config('request.jwt.claim.sub',member::text,true);
  perform public.set_place_follow(place,true);
  if not public.is_following_place(place) or (select count(*) from public.my_followed_places())<>1 then
    raise exception 'Member cannot access their followed public place';
  end if;
  begin
    perform public.admin_community_metrics();
    raise exception 'Ordinary member could access admin analytics';
  exception when insufficient_privilege then null;
  end;

  insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,
    license,scope,protocol,approved_by)
  select id,'notification-fixture','fixture','https://example.invalid/inventory',today,
    'Fixture license','Fixture scope','Fixture protocol',moderator
  from public.municipalities where slug=town_slug returning id into frame;
  insert into public.index_sampling_units(frame_id,source_key,name,place_type,geographic_stratum,responsibility_source,
    accessibility_applicable,scheduled_start,scheduled_end)
  values(frame,'fixture','Public Fixture Park','park','Fixture area','https://example.invalid/owner',true,today,today+1)
  returning id into unit;
  for i in 1..5 loop
    insert into public.public_space_assessments(idempotency_key,municipality_id,place_name,place_type,
      cleanliness,maintenance,access,receipt_hash,sampling_unit_id)
    select gen_random_uuid(),id,'Public Fixture Park','park','clear','clear','clear',gen_random_uuid()::text,unit
    from public.municipalities where slug=town_slug returning id into assessment;
    update public.public_space_assessments set review_state='accepted' where id=assessment;
    if i<5 and exists(select 1 from public.member_notifications where user_id=member and event_type='followed_place_updated')
    then raise exception 'A follower notification disclosed a suppressed observation count'; end if;
  end loop;
  update public.public_space_assessments set review_state='accepted' where id=assessment;
  if (select count(*) from public.member_notifications where user_id=member and event_type='followed_place_updated')<>1
  then raise exception 'Visible place update should notify its follower once'; end if;
end;
$$;
rollback;
