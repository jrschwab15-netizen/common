begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  town uuid;
  issue uuid;
  public_case uuid;
  contact uuid;
  mismatch uuid;
  town_slug text;
begin
  select id,slug into strict town,town_slug from public.municipalities order by id limit 1;
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
  values(moderator,'authority-reviewer@example.invalid',now(),'{"report_reward_moderator":true}');
  insert into auth.users(id) values(member);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,
    geo_status,media_approved,first_reported_at)
  values(town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,now()-interval '3 days')
  returning id,public_id into issue,public_case;
  perform set_config('request.jwt.claim.sub',member::text,true);
  perform public.set_issue_follow(public_case,true);
  if not public.is_following_issue(public_case) then
    raise exception 'Expected private follow to persist';
  end if;
  perform set_config('request.jwt.claim.sub',moderator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator,'aal','aal2',
    'session_id','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','amr',jsonb_build_array(
    jsonb_build_object('method','otp'),jsonb_build_object('method','totp')))::text,true);
  insert into auth.sessions(id,user_id) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',moderator);
  contact:=public.approve_authority_contact(town_slug,'Litter / public bins','Fixture Authority',
    'https://example.invalid/report','https://example.invalid/official-contact');
  mismatch:=public.approve_authority_contact(town_slug,'Street lighting','Other Authority',
    'https://example.invalid/lighting','https://example.invalid/official-contact');
  if (select count(*) from public.case_authority_contacts(public_case))<>1 or has_function_privilege(
    'authenticated','public.record_verified_authority_update(uuid,text,text,text,timestamptz)','execute')
  then raise exception 'Wrong-scope authority or direct routing access was exposed'; end if;
  begin
    perform public.record_registered_authority_update(public_case,mismatch,'delivered',
      'https://example.invalid/delivery',now()-interval '2 days');
    raise exception 'Wrong-category authority accepted';
  exception when raise_exception then
    if sqlerrm<>'Choose an approved authority for this issue' then raise; end if;
  end;
  begin
    perform public.record_verified_authority_update(public_case,'acknowledged','Fixture Authority',
      'https://example.invalid/ack',now()-interval '1 day');
    raise exception 'Acknowledgment was accepted without prior delivery';
  exception when raise_exception then
    if sqlerrm <> 'First record verified delivery to this authority' then raise; end if;
  end;
  perform public.record_registered_authority_update(public_case,contact,'delivered',
    'https://example.invalid/delivery',now()-interval '2 days');
  perform public.record_registered_authority_update(public_case,contact,'delivered',
    'https://example.invalid/delivery',now()-interval '2 days');
  perform public.record_registered_authority_update(public_case,contact,'reported_complete',
    'https://example.invalid/fix',now()-interval '1 day');
  if (select count(*) from public.routing_attempts where issue_id=issue)<>1
    or (select count(*) from public.member_notifications where user_id=member)<>2
    or not exists(select 1 from public.issues where id=issue and agency_status='closed' and maintenance_status='open')
  then raise exception 'Delivery, notifications, and reported completion must stay distinct'; end if;
end;
$$;
rollback;
