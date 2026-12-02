begin;
do $$
declare
  member uuid:=gen_random_uuid();
  opted_out uuid:=gen_random_uuid();
  town uuid;
  issue uuid;
  reference uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id) values(member),(opted_out);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,geo_status,media_approved,first_reported_at)
  values(town,'Fixture','Public graffiti','Fixture','published','eligible_verified',true,now()-interval '8 days')
  returning id,public_id into issue,reference;
  insert into public.member_issue_follows(member_id,issue_id) values(member,issue),(opted_out,issue);
  perform set_config('request.jwt.claim.sub',member::text,true);
  perform public.set_issue_follow_reminders(reference,true);
  perform public.enqueue_issue_follow_up_reminders();
  perform public.enqueue_issue_follow_up_reminders();
  if (select count(*) from public.member_notifications where user_id=member and event_type='issue_follow_up_reminder')<>1
    or exists(select from public.member_notifications where user_id=opted_out)
  then raise exception 'Reminder must require opt-in and be issued once within seven days'; end if;
end;
$$;
rollback;
