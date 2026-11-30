begin;
do $$
declare
  moderator uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  town uuid;
  issue uuid;
  report uuid;
  observed timestamptz;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into auth.users(id) values(moderator),(member);
  -- Both UTC dates straddle local midnight. November 1 is a 25-hour New York day.
  for i in 1..12 loop
    observed:=case when i<=11 then '2026-11-02 03:30:00+00'::timestamptz
                   else '2026-11-02 05:30:00+00'::timestamptz end;
    insert into public.issues(municipality_id,title,category,public_location,publication_status,
      geo_status,media_approved,first_reported_at)
    values(town,'Fixture','Litter / public bins','Fixture','published','eligible_verified',true,observed)
    returning id into issue;
    report:=gen_random_uuid();
    insert into public.submissions(id,user_id,issue_id,municipality_id,point,place_label,category,status,
      idempotency_key,claim_hash,photo_path,photo_mime,photo_bytes,created_at)
    values(report,member,issue,town,extensions.st_setsrid(extensions.st_makepoint(-71,42),4326),
      'Fixture','Litter / public bins','accepted',gen_random_uuid(),report::text,'fixture/photo','image/png',1,observed);
    perform public.approve_report_reward(report,moderator,'Fixture delayed review');
  end loop;
  if (select count(*) from public.report_points_ledger where beneficiary=member and amount=0)<>1
    or (select count(*) from public.report_points_ledger where beneficiary=member and amount=25)<>1
    or (select sum(amount) from public.report_points_ledger where beneficiary=member) is distinct from 125::bigint
    or not exists(select 1 from public.submissions s join public.report_points_ledger l on l.submission_id=s.id
      where l.beneficiary=member and l.amount=0 and s.status='accepted')
  then raise exception 'Local occurrence cap, DST boundary, or continued acceptance failed'; end if;
end;
$$;
rollback;
