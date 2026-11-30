begin;
do $$
declare
  town uuid;
  inviter uuid := gen_random_uuid();
  moderator uuid := gen_random_uuid();
  member uuid;
  invite uuid;
  report uuid;
  first_report uuid;
  issue uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users (id) values(inviter);
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'referral-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  perform set_config('request.jwt.claim.sub',inviter::text,true);
  select code into strict invite from public.my_referral_code();
  if (select code from public.my_referral_code()) is distinct from invite then
    raise exception 'Active invitations must be reusable';
  end if;

  for i in 1..4 loop
    member:=gen_random_uuid();
    insert into auth.users (id,raw_user_meta_data)
    values (member,jsonb_build_object('common_referral',invite::text));
    if exists(select 1 from public.member_referral_points p where p.referee=member) then
      raise exception 'Registration alone must not award referral points';
    end if;
    report:=gen_random_uuid();
    insert into public.issues(municipality_id,title,category,public_location,
      publication_status,geo_status,media_approved,first_reported_at)
    values (town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,now())
    returning id into issue;
    insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,status,
      idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
    values (report,member,issue,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
      'Fixture','Litter / public bins','accepted',gen_random_uuid(),report::text,'fixture/photo','image/png',1);
    perform public.approve_report_reward(report,moderator,'Fixture');
    if i=1 then first_report:=report; end if;
  end loop;

  if (select lifetime from public.my_report_points()) is distinct from 75::bigint then
    raise exception 'Three weekly referrals should count and the fourth should be capped';
  end if;
  perform public.reverse_report_reward(first_report,moderator,'Fixture reversal');
  perform public.reverse_report_reward(first_report,moderator,'Replayed reversal');
  if (select lifetime from public.my_report_points()) is distinct from 50::bigint then
    raise exception 'Referral reversal must apply once';
  end if;
  if (select count(*) from public.member_notifications where user_id=inviter and event_type='referral_awarded')<>3 then
    raise exception 'Expected notifications only for rewarded referrals';
  end if;

  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  perform public.revise_report_reward(first_report,true,'Confirmed fixture evidence');
  perform public.revise_report_reward(first_report,true,'Replay');
  perform set_config('request.jwt.claim.sub',inviter::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 75::bigint then
    raise exception 'Reinstating the original referral contribution must restore its bonus once';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform public.revise_report_reward(first_report,false,'Withdrew corrected fixture evidence');
  perform set_config('request.jwt.claim.sub',inviter::text,true);
  if (select lifetime from public.my_report_points()) is distinct from 50::bigint then
    raise exception 'Withdrawing the reinstated contribution must reverse its bonus once';
  end if;

  update public.member_referral_codes set expires_at=now() where code=invite;
  member:=gen_random_uuid();
  insert into auth.users (id,raw_user_meta_data)
  values (member,jsonb_build_object('common_referral',invite::text));
  if exists(select 1 from public.member_referrals r where r.referee=member) then
    raise exception 'Expired invitation attributed a referral';
  end if;
end;
$$;
rollback;
