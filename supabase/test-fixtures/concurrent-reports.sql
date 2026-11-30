-- G04 setup for two independent connections in the disposable CI database.
do $$
declare
  member uuid:='ace00000-0000-4000-8000-000000000001';
  moderator uuid:='ace00000-0000-4000-8000-000000000002';
  report uuid;
  town uuid;
  issue uuid;
begin
  insert into auth.users(id) values(member),(moderator);
  select id into strict town from public.municipalities order by id limit 1;
  foreach report in array array['ace00000-0000-4000-8000-000000000003'::uuid,
    'ace00000-0000-4000-8000-000000000004'::uuid] loop
    insert into public.issues(municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values(town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,now())
    returning id into issue;
    insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,status,
      idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes)
    values(report,member,issue,town,extensions.st_geomfromtext('POINT(-71 42)',4326),'Fixture',
      'Litter / public bins','accepted',gen_random_uuid(),report::text,report::text||'/original','image/png',1);
  end loop;
end;
$$;
