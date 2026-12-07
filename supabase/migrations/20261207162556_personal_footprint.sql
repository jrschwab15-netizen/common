insert into public.community_achievement_definitions(key,version,title,target) values
  ('first_spot',2,'First Spot',1), ('good_neighbor',2,'Good Neighbor',1),
  ('park_protector',2,'Park Protector',1), ('explorer',2,'Explorer',5),
  ('difference_maker',2,'Difference Maker',5), ('community_champion',2,'Community Champion',20)
on conflict(key,version) do nothing;

create or replace function public.my_footprint()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  member uuid := (select auth.uid());
  reports integer;
  improvements integer;
  towns integer;
  fixed_evidence integer;
  parks integer;
  awards jsonb;
begin
  if member is null then raise insufficient_privilege; end if;
  with contributions as (
    select s.issue_id,true as reported from public.submissions s
    where s.user_id=member and s.status='accepted'
      and not exists(select from public.report_reward_invalidations a where a.submission_id=s.id)
    union all
    select c.issue_id,false from public.community_checks c
    where c.user_id=member and c.answer and c.review_status='accepted'
  )
  select count(distinct i.id) filter(where c.reported),
    count(distinct i.id) filter(where i.maintenance_status='verified_fixed'),
    count(distinct i.municipality_id),
    count(distinct i.id) filter(where not c.reported and i.maintenance_status='verified_fixed'),
    count(distinct i.id) filter(where i.maintenance_status='verified_fixed' and
      i.category in ('Park / trail maintenance','damaged_playground','broken_bench','neglected_field',
        'damaged_court','broken_fence','damaged_trail','broken_drinking_fountain','public_restroom_issue'))
  into reports,improvements,towns,fixed_evidence,parks
  from contributions c join public.issues i on i.id=c.issue_id
  where i.publication_status='published' and i.geo_status='eligible_verified' and i.media_approved
    and (c.reported or i.maintenance_status='verified_fixed');

  insert into public.community_achievement_awards(user_id,key,version)
  select member,c.key,2 from (values
    ('first_spot',reports>=1),('good_neighbor',fixed_evidence>=1),
    ('park_protector',parks>=1),('explorer',towns>=5),
    ('difference_maker',improvements>=5),('community_champion',improvements>=20)
  ) c(key,eligible) where c.eligible
  on conflict(user_id,key,version) do nothing;

  select coalesce(jsonb_agg(d.title order by a.earned_at,d.title),'[]'::jsonb) into awards
  from public.community_achievement_awards a join public.community_achievement_definitions d using(key,version)
  where a.user_id=member and a.version=2;

  return jsonb_build_object('reports',reports,'improvements',improvements,'towns',towns,'milestones',awards);
end;
$$;
revoke all on function public.my_footprint() from public,anon;
grant execute on function public.my_footprint() to authenticated;

-- Keep the historical points reconciler from modifying verified-footprint awards.
do $migration$
declare
  original text:=pg_get_functiondef('public.reconcile_member_achievements(uuid)'::regprocedure);
begin
  if strpos(original,'where d.version=1')>0 then return; end if;
  if strpos(original,'cross join bonuses b')=0 then
    raise exception 'Legacy milestone reconciler needs an explicit version filter';
  end if;
  execute replace(original,'cross join bonuses b','cross join bonuses b where d.version=1');
end
$migration$;
