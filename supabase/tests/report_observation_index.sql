begin;
do $$
declare
  modeled numeric;
  fallback numeric;
begin
  select score into modeled from public.score_published_issues(10,6,100.0/90,100000,2000,100,100);
  select score into fallback from public.score_published_issues(10,6,100.0/90,100000,2000,null,null);
  if modeled is distinct from 77.7 or fallback is distinct from 72.9 then
    raise exception 'Unexpected fixture scores: %, %', modeled,fallback;
  end if;
  if exists(select from public.score_published_issues(0,0,0,null,null,null,null)) then
    raise exception 'Zero reports received a score';
  end if;
  if (select score from public.score_published_issues(1,0,.5,null,null,null,null)) is null then
    raise exception 'One report did not receive a score';
  end if;
  if (select resources from public.score_published_issues(10,6,100.0/90,100000,2000,200,100))
      > (select resources from public.score_published_issues(10,6,100.0/90,100000,2000,100,100)) then
    raise exception 'Higher spending raised the resource score';
  end if;
  if (select score from public.score_published_issues(10,7,90.0/90,100000,2000,100,100)) < modeled then
    raise exception 'Additional closure lowered the score';
  end if;
end $$;
do $$
declare
  town uuid;
  issue uuid;
begin
  select id into strict town from public.municipalities where slug='cambridge';
  insert into public.issues(municipality_id,title,category,public_location,publication_status,
    geo_status,first_reported_at)
  values(town,'Legacy public case','litter','Fixture','published','reported_unverified',now()-interval '3 days')
  returning id into issue;

  if not exists(select from public.latest_report_index where slug='cambridge' and reports=1 and fixed=0 and score is not null) then
    raise exception 'Published legacy issue did not produce a score';
  end if;
  update public.issues set maintenance_status='verified_fixed',verified_fixed_at=now() where id=issue;
  if not exists(select from public.latest_report_index where slug='cambridge' and reports=1 and fixed=1) then
    raise exception 'Closure did not refresh the score inputs';
  end if;
  update public.issues set maintenance_status='reopened',reopened_at=now() where id=issue;
  if not exists(select from public.latest_report_index where slug='cambridge' and reports=1 and fixed=0) then
    raise exception 'Reopen did not bring the issue back into the open count';
  end if;
  update public.issues set publication_status='private' where id=issue;
  if not exists(select from public.latest_report_index where slug='cambridge' and reports=0 and score is null and rank is null) then
    raise exception 'Private issue was still scored';
  end if;
end $$;
select public.refresh_report_index();
select public.refresh_report_index();
set local role anon;
select slug,score,grade from public.latest_report_index limit 1;
do $$
begin
  if has_function_privilege(current_user,'public.refresh_report_index()','EXECUTE') then
    raise exception 'Anonymous role can refresh scores';
  end if;
end $$;
rollback;
