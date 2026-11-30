-- Normalize independently reviewed contribution identities for downstream features.
create view public.community_contribution_events with (security_invoker=true) as
select 'report'::text as kind,l.submission_id as source_id,l.beneficiary as member_id,
  s.municipality_id,l.occurred_at,l.amount,
  s.status='accepted' and i.geo_status='eligible_verified' and i.publication_status='published' and not exists(
    select 1 from public.report_reward_invalidations x where x.submission_id=l.submission_id
  ) and not exists(select 1 from public.report_points_ledger r where r.reverses_id=l.id) as active
from public.report_points_ledger l join public.submissions s on s.id=l.submission_id
join public.issues i on i.id=s.issue_id
where l.reverses_id is null
union all
select case when a.assessment_mode='positive' then 'positive' else 'assessment' end,l.assessment_id,l.beneficiary,a.municipality_id,l.occurred_at,l.amount,a.review_state='accepted'
from public.assessment_points_ledger l join public.public_space_assessments a on a.id=l.assessment_id
where l.reverses_id is null
union all
select case when c.answer then 'verified_fix' else 'confirmation' end,
  l.check_id,l.beneficiary,i.municipality_id,l.occurred_at,l.amount,c.review_status='accepted'
from public.verification_points_ledger l
join public.community_checks c on c.id=l.check_id
join public.issues i on i.id=c.issue_id
where l.reverses_id is null;
revoke all on public.community_contribution_events from public,anon,authenticated;

create or replace function public.community_challenge_report_actions(p_member uuid,p_week date,p_joined_at timestamptz)
returns table(occurred_at timestamptz,submission_id uuid)
language sql stable security invoker set search_path = '' as $$
  select e.occurred_at,e.source_id from public.community_contribution_events e
  where e.member_id=p_member and e.active and e.kind in ('report','assessment','positive','confirmation')
    and e.occurred_at>=p_joined_at
    and e.occurred_at >= (p_week::timestamp at time zone 'America/New_York')
    and e.occurred_at < ((p_week+7)::timestamp at time zone 'America/New_York');
$$;

create or replace function public.reviewed_report_participation()
returns table (slug text,town text,contributions bigint,contributors bigint,rank bigint)
language sql stable security definer set search_path = '' as $$
  with counted as (
    select e.municipality_id,count(*) as contributions,count(distinct e.member_id) as contributors
    from public.community_contribution_events e
    where e.active and e.member_id is not null and e.municipality_id is not null
      and e.occurred_at >= (((now() at time zone 'America/New_York')::date-89)::timestamp at time zone 'America/New_York')
      and e.occurred_at < (((now() at time zone 'America/New_York')::date+1)::timestamp at time zone 'America/New_York')
    group by e.municipality_id having count(distinct e.member_id)>=10
  )
  select m.slug,m.name,c.contributions,c.contributors,rank() over(order by c.contributions desc)
  from counted c join public.municipalities m on m.id=c.municipality_id
  order by c.contributions desc,m.name,m.id;
$$;

create or replace function public.individual_report_leaderboard(p_period text,p_town_slug text default null)
returns table(pseudonym text,points bigint,rank bigint,cohort_size bigint)
language sql stable security definer set search_path = '' as $$
  with eligible_points as (
    select e.member_id as user_id,e.amount,e.occurred_at
    from public.community_contribution_events e
    left join public.municipalities m on m.id=e.municipality_id
    where e.active and (p_town_slug is null or m.slug=p_town_slug)
    union all select p.user_id,p.amount,p.occurred_at from public.community_challenge_points p where p_town_slug is null
    union all select p.inviter,p.amount,p.occurred_at from public.member_referral_points p where p_town_slug is null
  ), scores as (
    select p.user_id,p.pseudonym,sum(l.amount) as points
    from public.member_community_preferences p join eligible_points l on l.user_id=p.user_id
    where p.leaderboard_opt_in and p_period in ('month','lifetime')
      and (p_period='lifetime' or date_trunc('month',l.occurred_at at time zone 'America/New_York')=
        date_trunc('month',now() at time zone 'America/New_York'))
    group by p.user_id,p.pseudonym having sum(l.amount)>0
  ), ranked as (
    select scores.*,rank() over(order by scores.points desc) as rank,count(*) over() as cohort_size from scores
  )
  select ranked.pseudonym,ranked.points,ranked.rank,ranked.cohort_size
  from ranked where ranked.cohort_size>=10
  order by ranked.rank,ranked.pseudonym,ranked.user_id limit 100;
$$;

create function public.notify_verification_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.beneficiary is null then return new; end if;
  perform public.reconcile_community_challenge_points(new.beneficiary,new.occurred_at);
  if new.amount<>0 and not exists (
    select 1 from public.member_community_preferences where user_id=new.beneficiary and not in_app_notifications
  ) then
    insert into public.member_notifications(user_id,event_type,source_id,point_change)
    values(new.beneficiary,case when new.amount>0 then 'points_awarded' else 'points_reversed' end,
      'verification:'||new.id::text,new.amount)
    on conflict(user_id,event_type,source_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_verification_points() from public,anon,authenticated;
create trigger notify_verification_points after insert on public.verification_points_ledger
for each row execute function public.notify_verification_points();

create function public.reconcile_capped_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.reconcile_community_challenge_points(l.beneficiary,l.occurred_at)
  from public.verification_points_ledger l where l.check_id=new.id and l.amount=0;
  return new;
end;
$$;
revoke all on function public.reconcile_capped_verification() from public,anon,authenticated;
create trigger reconcile_capped_verification after update of review_status on public.community_checks
for each row when (old.review_status='accepted' and new.review_status='rejected')
execute function public.reconcile_capped_verification();

create table public.community_achievement_definitions (
  key text not null,
  version integer not null,
  title text not null,
  target integer not null check (target>0),
  primary key(key,version)
);
insert into public.community_achievement_definitions(key,version,title,target) values
  ('first_report',1,'First Report',1),('eagle_eye',1,'Eagle Eye',10),
  ('clean_streets',1,'Clean Streets',5),('local_hero',1,'Local Hero',5),
  ('park_steward',1,'Park Steward',5),('community_regular',1,'Community Regular',4),
  ('community_champion',1,'Community Champion',1000),('founding_contributor',1,'Founding Contributor',1);

create table public.founding_contributor_windows(
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  approved_by uuid not null references auth.users,
  approved_at timestamptz not null default now()
);

create table public.community_achievement_awards (
  user_id uuid references auth.users on delete cascade,
  key text not null,
  version integer not null,
  earned_at timestamptz not null default now(),
  revoked_at timestamptz,
  basis text,
  primary key(user_id,key,version),
  foreign key(key,version) references public.community_achievement_definitions
);
create table public.community_achievement_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  key text not null,
  version integer not null,
  active boolean not null,
  created_at timestamptz not null default now(),
  foreign key(user_id,key,version) references public.community_achievement_awards on delete cascade
);
alter table public.community_achievement_definitions enable row level security;
alter table public.founding_contributor_windows enable row level security;
alter table public.community_achievement_awards enable row level security;
alter table public.community_achievement_events enable row level security;
revoke all on public.community_achievement_definitions,public.founding_contributor_windows,
  public.community_achievement_awards,public.community_achievement_events from public,anon,authenticated;

create function public.approve_founding_contributor_window(p_start timestamptz,p_end timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare new_window uuid;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  insert into public.founding_contributor_windows(starts_at,ends_at,approved_by)
  values(p_start,p_end,(select auth.uid())) returning id into new_window;
  insert into public.admin_audit_log(actor,action,object_id,reason)
  values((select auth.uid()),'approve_founding_contributor_window',new_window,'Approved founding contributor period');
end;
$$;
revoke all on function public.approve_founding_contributor_window(timestamptz,timestamptz) from public,anon;
grant execute on function public.approve_founding_contributor_window(timestamptz,timestamptz) to authenticated;

create function public.reconcile_member_achievements(p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  criterion record;
  changed boolean;
begin
  if p_member is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member::text,612));
  for criterion in
    with member_events as (
      select * from public.community_contribution_events where member_id=p_member and active
    ), metrics as (
      select count(*) filter(where e.kind='report') as reports,
        count(*) filter(where e.kind='confirmation') as confirmations,
        count(*) filter(where a.cleanliness='clear') as cleanliness,
        count(*) filter(where e.kind='cleanup') as cleanups,
        count(*) filter(where a.place_type in ('park','playground')) as parks,
        count(distinct date_trunc('week',e.occurred_at at time zone 'America/New_York')) as weeks,
        min(e.occurred_at) as started,coalesce(sum(e.amount),0) as base_points
      from member_events e left join public.public_space_assessments a on e.kind in ('assessment','positive') and a.id=e.source_id
    ), heroes as (
      select count(distinct s.issue_id) as n from member_events e join public.submissions s on s.id=e.source_id
      where e.kind='report' and exists(
        select 1 from public.community_checks c join public.community_contribution_events fix
          on fix.kind='verified_fix' and fix.source_id=c.id and fix.active
        where c.issue_id=s.issue_id
      )
    ), bonuses as (
      select coalesce((select sum(amount) from public.community_challenge_points where user_id=p_member),0)
        +coalesce((select sum(amount) from public.member_referral_points where inviter=p_member),0) as points
    )
    select d.key,d.version,
      case d.key when 'first_report' then m.reports>=d.target when 'eagle_eye' then m.confirmations>=d.target
      when 'clean_streets' then m.cleanliness>=d.target or m.cleanups>=d.target when 'local_hero' then h.n>=d.target
      when 'park_steward' then m.parks>=d.target when 'community_regular' then m.weeks>=d.target
      when 'community_champion' then m.base_points+b.points>=d.target
      when 'founding_contributor' then exists(select 1 from public.founding_contributor_windows w
        where m.started>=w.starts_at and m.started<w.ends_at) end as eligible,
      case when d.key='clean_streets' then case when m.cleanups>=d.target then 'Reviewed safe cleanups' else 'Positive cleanliness observations' end end as basis
    from public.community_achievement_definitions d cross join metrics m cross join heroes h cross join bonuses b
  loop
    if criterion.eligible then
      insert into public.community_achievement_awards as award(user_id,key,version,basis)
      values(p_member,criterion.key,criterion.version,criterion.basis)
      on conflict(user_id,key,version) do update set revoked_at=null,basis=excluded.basis
      where award.revoked_at is not null;
    else
      update public.community_achievement_awards set revoked_at=now()
      where user_id=p_member and key=criterion.key and version=criterion.version and revoked_at is null;
    end if;
    changed:=found;
    if changed then
      insert into public.community_achievement_events(user_id,key,version,active)
      values(p_member,criterion.key,criterion.version,criterion.eligible);
      if criterion.eligible and not exists (
        select 1 from public.member_community_preferences where user_id=p_member and not in_app_notifications
      ) then
        insert into public.member_notifications(user_id,event_type,source_id)
        values(p_member,'achievement_earned',criterion.key||':'||criterion.version::text)
        on conflict(user_id,event_type,source_id) do nothing;
      end if;
    end if;
  end loop;
end;
$$;
revoke all on function public.reconcile_member_achievements(uuid) from public,anon,authenticated;

create or replace function public.my_reviewed_report_achievements()
returns table(achievement text)
language plpgsql security definer set search_path = '' as $$
declare member uuid := (select auth.uid());
begin
  if member is null then raise insufficient_privilege; end if;
  perform public.reconcile_member_achievements(member);
  return query select d.title||case when a.basis is null then '' else ' · '||a.basis end
  from public.community_achievement_awards a join public.community_achievement_definitions d using(key,version)
  where a.user_id=member and a.revoked_at is null order by d.title,d.version;
end;
$$;
