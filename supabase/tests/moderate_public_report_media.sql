begin;
do $$
declare
  member uuid:=gen_random_uuid();
  moderator uuid:=gen_random_uuid();
  town uuid;
  issue uuid;
  report uuid:=gen_random_uuid();
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id) values(member),(moderator);
  insert into public.issues(municipality_id,title,category,public_location,publication_status,geo_status,first_reported_at)
  values(town,'Fixture','Litter / public bins','Approximate location','published','reported_unverified',now())
  returning id into issue;
  insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,note,status,
    idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes,details_review_requested_at)
  values(report,member,issue,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
    'Fixture','Litter / public bins','Reviewed note','accepted',gen_random_uuid(),report::text,'fixture/photo','image/png',1,now());
  insert into public.media(submission_id,original_path) values(report,'fixture/photo');
  if has_function_privilege('authenticated','public.record_report_media_review(uuid,uuid,text,text,text)','execute')
    or has_function_privilege('service_role','public.publish_report_details(uuid,text,boolean)','execute') then
    raise exception 'Media review gate can be bypassed';
  end if;
  begin
    perform public.record_report_media_review(report,member,'approved','Self review','reports/'||repeat('a',64));
    raise exception 'Reporter was allowed to approve their own photo';
  exception when insufficient_privilege then null;
  end;
  perform public.record_report_media_review(report,moderator,'approved','Fixture review','reports/'||repeat('a',64));
  if not exists(select 1 from public.issues where id=issue and public_details and public_note='Reviewed note'
    and public_location='Approximate location')
    or not exists(select 1 from public.media where submission_id=report and privacy_status='approved'
      and derivative_path='reports/'||repeat('a',64))
  then raise exception 'Approval must publish reviewed details without revealing precise location'; end if;
end;
$$;
rollback;
