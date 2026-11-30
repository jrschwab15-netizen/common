create table public.assessment_points_ledger (
  id bigint generated always as identity primary key,
  assessment_id uuid not null references public.public_space_assessments,
  beneficiary uuid references auth.users on delete set null,
  occurred_at timestamptz not null,
  amount smallint not null check (amount in (-20,-5,0,5,20)),
  reverses_id bigint unique references public.assessment_points_ledger,
  policy_version integer not null default 1 check (policy_version=1),
  created_at timestamptz not null default now(),
  check ((amount<0)=(reverses_id is not null))
);
create unique index assessment_points_base on public.assessment_points_ledger(assessment_id) where reverses_id is null;
create index assessment_points_recipient_time on public.assessment_points_ledger(beneficiary,occurred_at);
alter table public.assessment_points_ledger enable row level security;
revoke all on public.assessment_points_ledger from public,anon,authenticated;
grant select on public.assessment_points_ledger to authenticated;
create policy own_assessment_points on public.assessment_points_ledger for select to authenticated
using(beneficiary=(select auth.uid()));

create function public.settle_assessment_points()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  moderator uuid;
  local_day timestamp;
  reward smallint;
  daily_cap integer;
begin
  if new.user_id is null then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,711));
  if old.review_state='accepted' and new.review_state='rejected' then
    insert into public.assessment_points_ledger(assessment_id,beneficiary,occurred_at,amount,reverses_id)
    select assessment_id,beneficiary,occurred_at,-amount,id from public.assessment_points_ledger
    where assessment_id=new.id and amount>0 on conflict(reverses_id) do nothing;
    return new;
  end if;
  if new.review_state<>'accepted' or new.sampling_unit_id is null then return new; end if;
  select l.actor into moderator from public.admin_audit_log l
  where l.object_id=new.id and l.action='review_space_assessment' and l.detail->>'decision'='accepted'
  order by l.created_at desc,l.id limit 1;
  if moderator is null or moderator=new.user_id then return new; end if;
  reward:=case when new.assessment_mode='positive' then 5 else 20 end;
  daily_cap:=case when new.assessment_mode='positive' then 5 else 3 end;
  local_day:=date_trunc('day',new.created_at at time zone 'America/New_York');
  if (select count(*) from public.assessment_points_ledger where beneficiary=new.user_id and amount=reward
    and occurred_at >= (local_day at time zone 'America/New_York')
    and occurred_at < ((local_day+interval '1 day') at time zone 'America/New_York')) >= daily_cap
  or exists (
    select 1 from public.assessment_points_ledger p
    join public.public_space_assessments a on a.id=p.assessment_id
    where p.beneficiary=new.user_id and a.sampling_unit_id=new.sampling_unit_id and p.amount>0
      and abs(extract(epoch from(p.occurred_at-new.created_at)))<86400
  ) then reward:=0; end if;
  insert into public.assessment_points_ledger(assessment_id,beneficiary,occurred_at,amount)
  values(new.id,new.user_id,new.created_at,reward)
  on conflict(assessment_id) where reverses_id is null do nothing;
  return new;
end;
$$;
revoke all on function public.settle_assessment_points() from public,anon,authenticated;
create trigger settle_assessment_points
after update of user_id,review_state on public.public_space_assessments
for each row when (old.user_id is distinct from new.user_id or old.review_state is distinct from new.review_state)
execute function public.settle_assessment_points();

create or replace function public.review_space_assessment(p_id uuid,p_decision text,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  assessment public.public_space_assessments;
  reviewer uuid := (select auth.uid());
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_decision is null or p_decision not in ('accepted','rejected')
    or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'A review decision and reason are required'; end if;
  select * into strict assessment from public.public_space_assessments where id=p_id for update;
  if assessment.user_id=reviewer then raise insufficient_privilege using message='Independent review is required'; end if;
  if assessment.review_state=p_decision then return; end if;
  if assessment.review_state='rejected' then raise exception 'A rejected assessment requires reconsideration'; end if;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(reviewer,'review_space_assessment',p_id,trim(p_reason),jsonb_build_object('decision',p_decision));
  update public.public_space_assessments set review_state=p_decision where id=p_id;
end;
$$;

create function public.claim_space_assessment(p_id uuid,p_hash text,p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  assessment public.public_space_assessments;
begin
  select * into assessment from public.public_space_assessments where id=p_id and receipt_hash=p_hash for update;
  if not found or p_user is null or (assessment.user_id is not null and assessment.user_id<>p_user)
  then raise insufficient_privilege using message='Assessment receipt unavailable'; end if;
  if assessment.user_id is null then
    update public.public_space_assessments set user_id=p_user where id=p_id;
  end if;
  return p_id;
end;
$$;
revoke all on function public.claim_space_assessment(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.claim_space_assessment(uuid,text,uuid) to service_role;

create or replace function public.my_report_points()
returns table(lifetime bigint,monthly bigint)
language sql stable security invoker set search_path = '' as $$
  with own_points as (
    select amount,occurred_at from public.report_points_ledger where beneficiary=(select auth.uid())
    union all select amount,occurred_at from public.community_challenge_points where user_id=(select auth.uid())
    union all select amount,occurred_at from public.member_referral_points where inviter=(select auth.uid())
    union all select amount,occurred_at from public.assessment_points_ledger where beneficiary=(select auth.uid())
  )
  select coalesce(sum(amount),0),coalesce(sum(amount) filter (
    where date_trunc('month',occurred_at at time zone 'America/New_York')=
          date_trunc('month',now() at time zone 'America/New_York')),0) from own_points;
$$;

create function public.notify_assessment_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.beneficiary is null or new.amount=0 or exists (
    select 1 from public.member_community_preferences where user_id=new.beneficiary and not in_app_notifications
  ) then return new; end if;
  insert into public.member_notifications(user_id,event_type,source_id,point_change)
  values(new.beneficiary,case when new.amount>0 then 'points_awarded' else 'points_reversed' end,
   'assessment:'||new.id::text,new.amount)
  on conflict(user_id,event_type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_assessment_points() from public,anon,authenticated;
create trigger notify_assessment_points after insert on public.assessment_points_ledger
for each row execute function public.notify_assessment_points();

create or replace function public.community_challenge_report_actions(p_member uuid,p_week date,p_joined_at timestamptz)
returns table(occurred_at timestamptz,submission_id uuid)
language sql stable security invoker set search_path = '' as $$
  select l.occurred_at,l.submission_id
  from public.report_points_ledger l
  where l.beneficiary=p_member and l.reverses_id is null and l.occurred_at>=p_joined_at
    and l.occurred_at >= (p_week::timestamp at time zone 'America/New_York')
    and l.occurred_at < ((p_week+7)::timestamp at time zone 'America/New_York')
    and not exists(select 1 from public.report_reward_invalidations r where r.submission_id=l.submission_id)
    and not exists(select 1 from public.report_points_ledger r where r.reverses_id=l.id)
  union all
  select l.occurred_at,l.assessment_id
  from public.assessment_points_ledger l
  join public.public_space_assessments a on a.id=l.assessment_id
  where l.beneficiary=p_member and l.reverses_id is null and a.review_state='accepted' and l.occurred_at>=p_joined_at
    and l.occurred_at >= (p_week::timestamp at time zone 'America/New_York')
    and l.occurred_at < ((p_week+7)::timestamp at time zone 'America/New_York');
$$;

create function public.update_challenge_after_assessment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.reconcile_community_challenge_points(new.beneficiary,new.occurred_at);
  return new;
end;
$$;
revoke all on function public.update_challenge_after_assessment() from public,anon,authenticated;
create trigger update_challenge_after_assessment
after insert on public.assessment_points_ledger for each row execute function public.update_challenge_after_assessment();

create function public.update_challenge_after_capped_assessment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.reconcile_community_challenge_points(p.beneficiary,p.occurred_at)
  from public.assessment_points_ledger p where p.assessment_id=new.id and p.amount=0;
  return new;
end;
$$;
revoke all on function public.update_challenge_after_capped_assessment() from public,anon,authenticated;
create trigger update_challenge_after_capped_assessment
after update of review_state on public.public_space_assessments
for each row when (old.review_state='accepted' and new.review_state='rejected')
execute function public.update_challenge_after_capped_assessment();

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
    union all
    select p.inviter,p.amount,p.occurred_at from public.member_referral_points p where p_town_slug is null
    union all
    select p.beneficiary,p.amount,p.occurred_at
    from public.assessment_points_ledger p
    join public.public_space_assessments a on a.id=p.assessment_id
    join public.municipalities m on m.id=a.municipality_id
    where p_town_slug is null or m.slug=p_town_slug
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
