begin;
do $$
declare member uuid:=gen_random_uuid(); report uuid:=gen_random_uuid(); audit_id uuid;
begin
  insert into auth.users(id) values(member);
  insert into public.member_community_preferences(user_id,leaderboard_opt_in) values(member,true);
  insert into public.submissions(id,user_id,point,place_label,category,note,idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
  values(report,member,extensions.st_geomfromtext('POINT(-71 42)',4326),'Test location','Litter / public bins',
    'Private text',gen_random_uuid(),gen_random_uuid()::text,report::text||'/original','image/jpeg',100);
  insert into public.admin_audit_log(actor,action,reason) values(member,'test','Fixture') returning id into audit_id;
  delete from auth.users where id=member;
  if exists(select from public.member_community_preferences where user_id=member)
    or not exists(select from public.submissions where id=report and user_id is null and note=''
      and claim_revoked_at is not null)
    or not exists(select from public.expired_upload_objects where path=report::text||'/original')
    or not exists(select from public.admin_audit_log where id=audit_id and actor is null)
  then raise exception 'Account erasure left an identifiable profile, capability or audit link'; end if;
end;
$$;
rollback;
