alter table public.community_challenge_weeks
  drop constraint community_challenge_weeks_goal_check,
  add constraint community_challenge_weeks_goal_check check (goal in (3, 5));

insert into public.community_challenge_templates(title) values ('The Neighborhood Five')
on conflict do nothing;

create or replace function public.join_community_challenge(p_week_start date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member uuid := (select auth.uid());
begin
  if member is null then raise insufficient_privilege using message = 'Sign in to join'; end if;
  if p_week_start is distinct from date_trunc('week', now() at time zone 'America/New_York')::date
  then raise exception 'This challenge is not open'; end if;

  insert into public.community_challenge_weeks(week_start, title, goal, reward)
  values (p_week_start, 'The Neighborhood Five', 5, 50)
  on conflict (week_start) do nothing;

  insert into public.community_challenge_memberships(user_id, week_start)
  values (member, p_week_start)
  on conflict do nothing;
end;
$$;

create or replace function public.current_community_challenge()
returns table (week_start date,title text,goal smallint,reward smallint,joined boolean,progress bigint,completed boolean)
language sql stable security definer set search_path = '' as $$
  with local_week as (
    select date_trunc('week', now() at time zone 'America/New_York')::date as monday
  )
  select x.monday,
    coalesce(nullif(concat_ws(' · ', w.title, t.name), ''), 'The Neighborhood Five'),
    coalesce(w.goal, 5::smallint), coalesce(w.reward, 50::smallint), m.joined_at is not null,
    (select count(*) from public.community_challenge_report_actions(m.user_id,w.week_start,m.joined_at)),
    exists(select from public.community_challenge_points p where p.user_id=m.user_id and p.week_start=w.week_start
      group by p.user_id,p.week_start having sum(p.amount)=50)
  from local_week x
  left join public.community_challenge_weeks w on w.week_start=x.monday
  left join public.municipalities t on t.id=w.municipality_id
  left join public.community_challenge_memberships m on m.week_start=w.week_start and m.user_id=(select auth.uid());
$$;

create or replace function public.reconcile_community_challenge_points(p_user uuid, p_occurred_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  member public.community_challenge_memberships;
  challenge_goal smallint;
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

  select goal into strict challenge_goal from public.community_challenge_weeks where week_start=member.week_start;

  select coalesce(sum(amount),0), coalesce(max(revision),0)
  into active_amount,previous_revision
  from public.community_challenge_points where user_id=member.user_id and week_start=member.week_start;

  select a.occurred_at into threshold_at
  from public.community_challenge_report_actions(member.user_id, member.week_start, member.joined_at) a
  order by a.occurred_at,a.submission_id offset (challenge_goal - 1) limit 1;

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

create or replace function public.schedule_challenge_template(p_week date,p_title text,p_town uuid)
returns void language plpgsql security definer set search_path='' as $$
declare local_week date:=date_trunc('week',now() at time zone 'America/New_York')::date;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_week is null or p_week<local_week or extract(isodow from p_week)<>1
    or not exists(select from public.community_challenge_templates where title=p_title)
  then raise exception 'Choose a template and a current or future Monday'; end if;
  insert into public.community_challenge_weeks(week_start,title,municipality_id,goal) values(p_week,p_title,p_town,case when p_title='The Neighborhood Five' then 5 else 3 end)
    on conflict(week_start) do nothing;
  if found then
    insert into public.admin_audit_log(actor,action,reason,detail)
    values(auth.uid(),'publish_community_challenge','Scheduled weekly challenge',
      jsonb_build_object('week_start',p_week,'title',p_title,'municipality_id',p_town));
  elsif not exists(select from public.community_challenge_weeks where week_start=p_week and title=p_title
    and municipality_id is not distinct from p_town)
  then raise exception 'A different challenge is already scheduled that week'; end if;
end;
$$;
