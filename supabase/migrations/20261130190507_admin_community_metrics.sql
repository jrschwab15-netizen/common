create function public.admin_community_metrics()
returns table(metric text,value bigint,denominator bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;

  return query
  with dates as (
    select (now() at time zone 'America/New_York')::date as today
  ), activity as (
    select member_id,(occurred_at at time zone 'America/New_York')::date as day
    from public.community_contribution_events where active and member_id is not null
    group by member_id,day
  ), first_seen as (
    select member_id,min(day) as first_day from activity group by member_id
  ), retained as (
    select v.days,count(*) filter(where f.first_day+v.days<d.today) as eligible,
      count(*) filter(where f.first_day+v.days<d.today and exists(
        select 1 from activity a where a.member_id=f.member_id and a.day=f.first_day+v.days
      )) as returned
    from dates d cross join (values (7),(30)) v(days) left join first_seen f on true group by v.days
  ), reports as (
    select count(*) filter(where status<>'awaiting_upload') as submitted,
      count(*) filter(where status='under_review') as pending,
      count(*) filter(where status='rejected') as rejected,
      count(*) filter(where claimed_at is not null) as claimed,
      count(*) filter(where status<>'awaiting_upload' and (user_id is null or claimed_at is not null)) as guest
    from public.submissions
  ), points as (
    select amount from public.report_points_ledger
    union all select amount from public.assessment_points_ledger
    union all select amount from public.verification_points_ledger
    union all select amount from public.community_challenge_points
    union all select amount from public.member_referral_points
  ), checks as (
    select count(*) as reviewed,count(*) filter(where review_status='accepted') as accepted
    from public.community_checks where review_status in ('accepted','rejected')
  )
  select 'daily_contributors',count(distinct a.member_id),null::bigint from activity a cross join dates d where a.day=d.today
  union all select 'weekly_contributors',count(distinct a.member_id),null from activity a cross join dates d
    where a.day>=date_trunc('week',d.today)::date and a.day<=d.today
  union all select 'monthly_contributors',count(distinct a.member_id),null from activity a cross join dates d
    where a.day>=date_trunc('month',d.today)::date and a.day<=d.today
  union all select 'new_contributors_this_month',count(*),null from first_seen f cross join dates d
    where f.first_day>=date_trunc('month',d.today)::date and f.first_day<=d.today
  union all select 'returning_contributors_this_month',count(*),null from first_seen f cross join dates d
    where f.first_day<date_trunc('month',d.today)::date and exists(select 1 from activity a where a.member_id=f.member_id
      and a.day>=date_trunc('month',d.today)::date and a.day<=d.today)
  union all select 'contributors_since_launch',count(*),null from first_seen
  union all select 'registered_accounts',count(*),null from auth.users where email_confirmed_at is not null
  union all select 'return_day_'||r.days,r.returned,r.eligible from retained r
  union all select 'report_intake',submitted,null from reports
  union all select 'reports_pending_review',pending,null from reports
  union all select 'reports_rejected',rejected,submitted from reports
  union all select 'guest_claims',claimed,guest from reports
  union all select 'checks_accepted',accepted,reviewed from checks
  union all select 'published_open_issues',count(*),null from public.issues
    where publication_status='published' and maintenance_status in ('open','reopened')
  union all select 'published_verified_fixes',count(*),null from public.issues
    where publication_status='published' and maintenance_status='verified_fixed'
  union all select 'points_awarded',coalesce(sum(amount),0),null from points where amount>0
  union all select 'points_reversed',coalesce(-sum(amount),0),null from points where amount<0
  union all select 'challenge_memberships',count(*),null from public.community_challenge_memberships
  union all select 'ranked_participation_towns',count(*),null from public.reviewed_report_participation()
  union all select 'approved_sampling_towns',count(distinct municipality_id),null from public.index_sampling_frames;
end;
$$;
revoke all on function public.admin_community_metrics() from public,anon;
grant execute on function public.admin_community_metrics() to authenticated;
