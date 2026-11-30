create table public.community_challenge_weeks (
  week_start date primary key check (extract(isodow from week_start) = 1),
  title text not null default 'Community Scout',
  goal smallint not null default 3 check (goal = 3),
  reward smallint not null default 50 check (reward = 50),
  published_at timestamptz not null default now()
);

create table public.community_challenge_memberships (
  user_id uuid references auth.users on delete cascade,
  week_start date references public.community_challenge_weeks,
  joined_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

create table public.community_challenge_points (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  week_start date not null,
  revision integer not null check (revision > 0),
  amount smallint not null check (amount in (-50,50)),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, week_start, revision),
  foreign key (user_id, week_start) references public.community_challenge_memberships on delete cascade
);
create index community_challenge_points_member_time on public.community_challenge_points (user_id, occurred_at);

alter table public.community_challenge_weeks enable row level security;
alter table public.community_challenge_memberships enable row level security;
alter table public.community_challenge_points enable row level security;
revoke all on public.community_challenge_weeks, public.community_challenge_memberships,
  public.community_challenge_points from public, anon, authenticated;
grant select on public.community_challenge_points to authenticated;
create policy own_challenge_points on public.community_challenge_points for select to authenticated
using (user_id = (select auth.uid()));

create function public.publish_community_challenge(p_week_start date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_week date := date_trunc('week', now() at time zone 'America/New_York')::date;
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Admin access with MFA is required';
  end if;
  if p_week_start is null or p_week_start not in (current_week, current_week + 7) then
    raise exception 'Choose this Monday or next Monday';
  end if;
  insert into public.community_challenge_weeks (week_start) values (p_week_start)
  on conflict do nothing;
  if found then
    insert into public.admin_audit_log (actor, action, reason, detail)
    values ((select auth.uid()), 'publish_community_challenge', 'Publish the weekly Community Scout challenge',
      jsonb_build_object('week_start', p_week_start));
  end if;
end;
$$;

create function public.join_community_challenge(p_week_start date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member uuid := (select auth.uid());
begin
  if member is null then raise insufficient_privilege using message = 'Sign in to join'; end if;
  if p_week_start is distinct from date_trunc('week', now() at time zone 'America/New_York')::date
    or not exists (select 1 from public.community_challenge_weeks where week_start = p_week_start)
  then raise exception 'This challenge is not open'; end if;
  insert into public.community_challenge_memberships (user_id, week_start)
  values (member, p_week_start)
  on conflict do nothing;
end;
$$;

create function public.community_challenge_report_actions(p_member uuid, p_week date, p_joined_at timestamptz)
returns table (occurred_at timestamptz, submission_id uuid)
language sql stable security invoker set search_path = '' as $$
  select l.occurred_at,l.submission_id
  from public.report_points_ledger l
  where l.beneficiary = p_member and l.reverses_id is null
    and l.occurred_at >= p_joined_at
    and l.occurred_at >= (p_week::timestamp at time zone 'America/New_York')
    and l.occurred_at < ((p_week+7)::timestamp at time zone 'America/New_York')
    and not exists (select 1 from public.report_reward_invalidations r where r.submission_id = l.submission_id)
    and not exists (select 1 from public.report_points_ledger r where r.reverses_id = l.id);
$$;

create function public.reconcile_community_challenge_points(p_user uuid, p_occurred_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member public.community_challenge_memberships;
  active_amount bigint;
  previous_revision integer;
  threshold_at timestamptz;
  original_occurrence timestamptz;
  change smallint;
begin
  if p_user is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,711));
  select * into member from public.community_challenge_memberships
  where user_id = p_user
    and week_start = date_trunc('week', p_occurred_at at time zone 'America/New_York')::date;
  if not found then return; end if;

  select coalesce(sum(amount),0), coalesce(max(revision),0)
  into active_amount,previous_revision
  from public.community_challenge_points where user_id=member.user_id and week_start=member.week_start;

  select a.occurred_at into threshold_at
  from public.community_challenge_report_actions(member.user_id, member.week_start, member.joined_at) a
  order by a.occurred_at,a.submission_id offset 2 limit 1;

  change := case when threshold_at is not null and active_amount=0 then 50
                 when threshold_at is null and active_amount=50 then -50 end;
  if change is null then return; end if;
  if change < 0 then
    select occurred_at into original_occurrence
    from public.community_challenge_points where user_id=member.user_id and week_start=member.week_start
    order by revision desc limit 1;
  end if;

  insert into public.community_challenge_points (user_id,week_start,revision,amount,occurred_at)
  values (member.user_id,member.week_start,previous_revision+1,change,
          case when change>0 then threshold_at else original_occurrence end);
  return;
end;
$$;
create function public.update_challenge_after_report_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.reconcile_community_challenge_points(new.beneficiary,new.occurred_at);
  return new;
end;
$$;

-- Capped reports can count toward challenges without a base award to reverse.
create function public.update_challenge_after_capped_invalidation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.reconcile_community_challenge_points(l.beneficiary,l.occurred_at)
  from public.report_points_ledger l
  where l.submission_id = new.submission_id and l.reverses_id is null and l.amount = 0;
  return new;
end;
$$;

revoke all on function public.reconcile_community_challenge_points(uuid,timestamptz),
  public.community_challenge_report_actions(uuid,date,timestamptz),
  public.update_challenge_after_report_points(),public.update_challenge_after_capped_invalidation()
  from public,anon,authenticated;

create trigger update_challenge_after_report_points
after insert on public.report_points_ledger
for each row execute function public.update_challenge_after_report_points();

create trigger update_challenge_after_capped_invalidation
after insert on public.report_reward_invalidations
for each row execute function public.update_challenge_after_capped_invalidation();

create function public.current_community_challenge()
returns table (week_start date, title text, goal smallint, reward smallint, joined boolean, progress bigint, completed boolean)
language sql stable security definer set search_path = '' as $$
  select w.week_start,w.title,w.goal,w.reward,m.joined_at is not null,
    (select count(*) from public.community_challenge_report_actions(m.user_id,w.week_start,m.joined_at)),
    exists (select 1 from public.community_challenge_points p
      where p.user_id=m.user_id and p.week_start=w.week_start
      group by p.user_id,p.week_start having sum(p.amount)=50)
  from public.community_challenge_weeks w
  left join public.community_challenge_memberships m on m.week_start=w.week_start and m.user_id=(select auth.uid())
  where w.week_start=date_trunc('week',now() at time zone 'America/New_York')::date;
$$;
revoke all on function public.publish_community_challenge(date),public.join_community_challenge(date),
  public.current_community_challenge() from public,anon;
grant execute on function public.publish_community_challenge(date),public.join_community_challenge(date) to authenticated;
grant execute on function public.current_community_challenge() to anon,authenticated;

create or replace function public.my_report_points()
returns table (lifetime bigint, monthly bigint)
language sql stable security invoker set search_path = '' as $$
  with own_points as (
    select amount,occurred_at from public.report_points_ledger where beneficiary=(select auth.uid())
    union all
    select amount,occurred_at from public.community_challenge_points where user_id=(select auth.uid())
  )
  select coalesce(sum(amount),0), coalesce(sum(amount) filter (
    where date_trunc('month',occurred_at at time zone 'America/New_York') =
          date_trunc('month',now() at time zone 'America/New_York')),0)
  from own_points;
$$;

create function public.notify_community_challenge_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.member_community_preferences where user_id=new.user_id and not in_app_notifications) then
    return new;
  end if;
  insert into public.member_notifications (user_id,event_type,source_id,point_change)
  values (new.user_id,case when new.amount>0 then 'challenge_completed' else 'challenge_points_reversed' end,
    'challenge:' || new.id::text,new.amount)
  on conflict (user_id,event_type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_community_challenge_points() from public,anon,authenticated;
create trigger notify_community_challenge_points
after insert on public.community_challenge_points
for each row execute function public.notify_community_challenge_points();

create or replace function public.individual_report_leaderboard(p_period text, p_town_slug text default null)
returns table (pseudonym text, points bigint, rank bigint, cohort_size bigint)
language sql stable security definer set search_path = '' as $$
  with eligible_points as (
    select l.beneficiary as user_id,l.amount,l.occurred_at
    from public.report_points_ledger l
    join public.submissions s on s.id=l.submission_id
    left join public.municipalities m on m.id=s.municipality_id
    where p_town_slug is null or m.slug=p_town_slug
    union all
    select p.user_id,p.amount,p.occurred_at
    from public.community_challenge_points p where p_town_slug is null
  ), scores as (
    select p.user_id,p.pseudonym,sum(l.amount) as points
    from public.member_community_preferences p
    join eligible_points l on l.user_id=p.user_id
    where p.leaderboard_opt_in and p_period in ('month','lifetime')
      and (p_period='lifetime' or date_trunc('month', l.occurred_at at time zone 'America/New_York') =
        date_trunc('month', now() at time zone 'America/New_York'))
    group by p.user_id,p.pseudonym
    having sum(l.amount)>0
  ), ranked as (
    select scores.*,rank() over (order by scores.points desc) as rank,count(*) over () as cohort_size
    from scores
  )
  select ranked.pseudonym,ranked.points,ranked.rank,ranked.cohort_size
  from ranked where ranked.cohort_size>=10
  order by ranked.rank,ranked.pseudonym,ranked.user_id limit 100;
$$;
