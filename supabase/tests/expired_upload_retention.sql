begin;
do $$
declare
  stale uuid:=gen_random_uuid();
  recent uuid:=gen_random_uuid();
  item uuid;
begin
  foreach item in array array[stale,recent] loop
    insert into public.submissions(id,idempotency_key,point,place_label,category,claim_hash,
      photo_path,photo_mime,photo_bytes,created_at)
    values(item,gen_random_uuid(),extensions.st_geomfromtext('POINT(-71 42)',4326),'Fixture',
      'Litter / public bins',item::text,item::text||'/original','image/jpeg',100,
      case when item=stale then now()-interval '25 hours' else now() end);
  end loop;
  perform public.collect_expired_uploads();
  perform public.collect_expired_uploads();
  if exists(select from public.submissions where id=stale)
     or not exists(select from public.submissions where id=recent)
     or not exists(select from public.expired_upload_objects where path=stale::text||'/original'
       and remove_after>=now()+interval '3 hours')
     or has_function_privilege('authenticated','public.collect_expired_uploads()','execute')
  then raise exception 'Expired upload retention failed'; end if;
end;
$$;
rollback;
