create table public.report_reward_revisions (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.report_reward_invalidations,
  beneficiary uuid not null references auth.users,
  revision integer not null check(revision>0),
  enabled boolean not null,
  amount smallint not null check(amount in (-25,-10,0,10,25)),
  occurred_at timestamptz not null,
  moderator uuid not null references auth.users,
  reason text not null check(length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  unique(submission_id,revision),
  check(amount=0 or enabled=(amount>0))
);
create index report_reward_revisions_member on public.report_reward_revisions(beneficiary,occurred_at);
alter table public.report_reward_revisions enable row level security;
revoke all on public.report_reward_revisions from public,anon,authenticated;
grant select on public.report_reward_revisions to authenticated;
create policy own_report_reward_revisions on public.report_reward_revisions to authenticated
using(beneficiary=(select auth.uid()));

alter table public.member_referral_points
  add column report_revision_id bigint unique references public.report_reward_revisions;
alter table public.member_referral_points drop constraint member_referral_points_check;
alter table public.member_referral_points add constraint member_referral_points_compensation_check
  check (case when report_revision_id is not null then reverses_id is null and amount<>0
    else (amount<0)=(reverses_id is not null) end);
drop index public.member_referral_first_decision;
create unique index member_referral_first_decision on public.member_referral_points(referee)
  where reverses_id is null and report_revision_id is null;

create function public.revise_report_reward(p_submission uuid,p_enabled boolean,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  moderator uuid := (select auth.uid());
  report public.submissions;
  original public.report_points_ledger;
  prior public.report_reward_revisions;
  review public.report_reward_reviews;
  revision_id bigint;
  referral public.member_referral_points;
  referral_balance bigint;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_enabled is null or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'A decision and reason are required'; end if;
  select * into strict report from public.submissions where id=p_submission for update;
  select * into strict original from public.report_points_ledger
  where submission_id=p_submission and reverses_id is null;
  select * into strict review from public.report_reward_reviews where submission_id=p_submission;
  if report.user_id is null or original.beneficiary is distinct from report.user_id
    or report.user_id=moderator then raise insufficient_privilege; end if;
  if not exists(select 1 from public.report_reward_invalidations where submission_id=p_submission)
  then raise exception 'A prior invalidation is required'; end if;
  if p_enabled and (report.status<>'accepted' or review.issue_id is distinct from report.issue_id
    or not exists(
      select 1 from public.issues i where i.id=report.issue_id and i.geo_status='eligible_verified'
        and i.publication_status='published' and i.municipality_id=report.municipality_id
    ) or exists(select 1 from public.public_issue_merges where source_issue=report.issue_id)
  ) then raise exception 'Current report evidence is ineligible'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(report.user_id::text,711));
  select * into prior from public.report_reward_revisions
  where submission_id=p_submission order by revision desc limit 1;
  if coalesce(prior.enabled,false)=p_enabled then return; end if;

  insert into public.report_reward_revisions(submission_id,beneficiary,revision,enabled,amount,occurred_at,moderator,reason)
  values(p_submission,report.user_id,coalesce(prior.revision,0)+1,p_enabled,
    case when p_enabled then original.amount else -original.amount end,original.occurred_at,moderator,trim(p_reason))
  returning id into revision_id;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(moderator,case when p_enabled then 'reinstate_report_reward' else 'revoke_reinstated_report_reward' end,
    p_submission,trim(p_reason),jsonb_build_object('revision',coalesce(prior.revision,0)+1,'amount',
      case when p_enabled then original.amount else -original.amount end));
  if original.amount<>0 and not exists(select 1 from public.member_community_preferences
      where user_id=report.user_id and not in_app_notifications) then
    insert into public.member_notifications(user_id,event_type,source_id,point_change)
    values(report.user_id,case when p_enabled then 'points_awarded' else 'points_reversed' end,
      'report-revision:'||revision_id::text,case when p_enabled then original.amount else -original.amount end)
    on conflict(user_id,event_type,source_id) do nothing;
  end if;
  select * into referral from public.member_referral_points
  where referee=report.user_id and contribution_kind='report' and contribution_id=p_submission
    and reverses_id is null and report_revision_id is null and amount>0;
  if found then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(referral.inviter::text,513));
    select coalesce(sum(amount),0) into referral_balance
    from public.member_referral_points where referee=report.user_id;
    if (p_enabled and referral_balance=0) or (not p_enabled and referral_balance=referral.amount) then
      insert into public.member_referral_points(referee,inviter,contribution_kind,contribution_id,
        occurred_at,amount,report_revision_id)
      values(referral.referee,referral.inviter,referral.contribution_kind,referral.contribution_id,
        referral.occurred_at,case when p_enabled then referral.amount else -referral.amount end,revision_id);
    end if;
  end if;
  perform public.reconcile_community_challenge_points(report.user_id,original.occurred_at);
  perform public.reconcile_member_achievements(report.user_id);
end;
$$;
revoke all on function public.revise_report_reward(uuid,boolean,text) from public,anon;
grant execute on function public.revise_report_reward(uuid,boolean,text) to authenticated;

create or replace view public.community_contribution_events with (security_invoker=true) as
select 'report'::text as kind,l.submission_id as source_id,l.beneficiary as member_id,
  s.municipality_id,l.occurred_at,l.amount,
  s.status='accepted' and i.geo_status='eligible_verified' and i.publication_status='published' and coalesce((select r.enabled from public.report_reward_revisions r
    where r.submission_id=l.submission_id order by r.revision desc limit 1),
    not exists(select 1 from public.report_reward_invalidations x where x.submission_id=l.submission_id)
    and not exists(select 1 from public.report_points_ledger r where r.reverses_id=l.id)) as active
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
where l.reverses_id is null
union all
select 'cleanup',l.cleanup_id,l.member_id,p.municipality_id,l.occurred_at,l.amount,c.state='accepted'
from public.cleanup_points_ledger l join public.cleanup_submissions c on c.id=l.cleanup_id
join public.verified_public_places p on p.id=c.place_id where l.reverses_id is null;

create or replace function public.my_report_points()
returns table(lifetime bigint,monthly bigint)
language sql stable security invoker set search_path = '' as $$
  with own_points as (
    select amount,occurred_at from public.report_points_ledger where beneficiary=(select auth.uid())
    union all select amount,occurred_at from public.community_challenge_points where user_id=(select auth.uid())
    union all select amount,occurred_at from public.member_referral_points where inviter=(select auth.uid())
    union all select amount,occurred_at from public.assessment_points_ledger where beneficiary=(select auth.uid())
    union all select amount,occurred_at from public.verification_points_ledger where beneficiary=(select auth.uid())
    union all select amount,occurred_at from public.report_reward_revisions where beneficiary=(select auth.uid())
    union all select amount,occurred_at from public.cleanup_points_ledger where member_id=(select auth.uid())
  )
  select coalesce(sum(amount),0),coalesce(sum(amount) filter (
    where date_trunc('month',occurred_at at time zone 'America/New_York')=
          date_trunc('month',now() at time zone 'America/New_York')),0) from own_points;
$$;


create or replace function public.my_community_points_activity()
returns table(event_id text,category text,amount smallint,created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with events as (
    select 'report:'||l.id::text as event_id,'Reviewed report'::text as category,l.amount,l.created_at
    from public.report_points_ledger l where l.beneficiary=(select auth.uid())
    union all select 'report-revision:'||l.id::text,'Report reward review revision',l.amount,l.created_at
    from public.report_reward_revisions l where l.beneficiary=(select auth.uid())
    union all select 'assessment:'||l.id::text,'Public-space assessment',l.amount,l.created_at
    from public.assessment_points_ledger l where l.beneficiary=(select auth.uid())
    union all select 'verification:'||l.id::text,'Independent verification',l.amount,l.created_at
    from public.verification_points_ledger l where l.beneficiary=(select auth.uid())
    union all select 'cleanup:'||l.id::text,'Reviewed cleanup',l.amount,l.created_at
    from public.cleanup_points_ledger l where l.member_id=(select auth.uid())
    union all select 'challenge:'||l.id::text,'Weekly challenge',l.amount,l.created_at
    from public.community_challenge_points l where l.user_id=(select auth.uid())
    union all select 'referral:'||l.id::text,'Contributor referral',l.amount,l.created_at
    from public.member_referral_points l where l.inviter=(select auth.uid())
  )
  select e.event_id,e.category,e.amount,e.created_at from events e
  where e.amount<>0 order by e.created_at desc,e.event_id limit 50;
$$;

create function public.report_reward_revision_queue()
returns table (submission_id uuid, public_id uuid, category text, town text,
  location text, submitted_at timestamptz, review_state text, decision_reason text,can_reinstate boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Report review permission is required';
  end if;

  return query
    select s.id, i.public_id, s.category, m.name, i.public_location, s.created_at,
      case when revision.enabled then 'reinstated'
           when invalidation.submission_id is not null then 'revoked'
           when denial.submission_id is not null then 'denied'
           when review.submission_id is not null then 'approved'
           else 'pending' end,
      coalesce(revision.reason,invalidation.reason,denial.reason,review.reason),
      invalidation.submission_id is not null and s.user_id is not null and exists(
        select 1 from public.report_points_ledger points where points.submission_id=s.id and points.reverses_id is null
      )
    from public.submissions s
    join public.issues i on i.id = s.issue_id and i.municipality_id = s.municipality_id
    join public.municipalities m on m.id = s.municipality_id
    left join public.report_reward_reviews review on review.submission_id = s.id
    left join public.report_reward_invalidations invalidation on invalidation.submission_id = s.id
    left join lateral (
      select r.enabled,r.reason from public.report_reward_revisions r
      where r.submission_id=s.id order by r.revision desc limit 1
    ) revision on true
    left join public.report_reward_denials denial on denial.submission_id = s.id
    where s.status = 'accepted' and i.publication_status = 'published'
      and i.geo_status in ('reported_unverified', 'eligible_verified')
      and (s.user_id is null or s.user_id <> (select auth.uid()))
    order by s.created_at desc, s.id
    limit 100;
end;
$$;

revoke all on function public.report_reward_revision_queue() from public,anon;
grant execute on function public.report_reward_revision_queue() to authenticated;

create or replace function public.reconcile_referral_contribution(p_kind text,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  contribution record;
  referral public.member_referrals;
  original public.member_referral_points;
  week_at timestamp;
  reward smallint :=25;
begin
  select * into contribution from public.community_contribution_events e
    where e.kind=p_kind and e.source_id=p_id;
  if not found or contribution.member_id is null then return; end if;
  select * into referral from public.member_referrals where referee=contribution.member_id;
  if not found then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(contribution.member_id::text,711));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(referral.inviter::text,513));

  select * into original from public.member_referral_points where referee=referral.referee and reverses_id is null and report_revision_id is null;
  if found then
    if original.contribution_kind=p_kind and original.contribution_id=p_id and not contribution.active and original.amount>0 then
      insert into public.member_referral_points(referee,inviter,contribution_kind,contribution_id,occurred_at,amount,reverses_id)
      values(original.referee,original.inviter,original.contribution_kind,original.contribution_id,
        original.occurred_at,-original.amount,original.id)
      on conflict(reverses_id) do nothing;
    end if;
    return;
  end if;
  if not contribution.active then return; end if;

  week_at:=date_trunc('week',contribution.occurred_at at time zone 'America/New_York');
  if (select count(*) from public.member_referral_points where inviter=referral.inviter and amount>0 and report_revision_id is null
    and occurred_at >= (week_at at time zone 'America/New_York')
    and occurred_at < ((week_at+interval '7 days') at time zone 'America/New_York'))>=3 then reward:=0; end if;
  insert into public.member_referral_points(referee,inviter,contribution_kind,contribution_id,occurred_at,amount)
  values(referral.referee,referral.inviter,p_kind,p_id,contribution.occurred_at,reward);
end;
$$;
