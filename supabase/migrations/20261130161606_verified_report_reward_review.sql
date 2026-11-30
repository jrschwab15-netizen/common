-- A reversal before a guest claims a report must prevent a deferred award.
create table public.report_reward_invalidations (
  submission_id uuid primary key references public.report_reward_reviews,
  reviewer_id uuid not null references auth.users,
  reason text not null check (length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);
alter table public.report_reward_invalidations enable row level security;
revoke all on public.report_reward_invalidations from public, anon, authenticated, service_role;
grant select, insert on public.report_reward_invalidations to service_role;

create or replace function public.reconcile_report_points(p_submission uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
  local_day timestamp;
  points smallint;
begin
  select * into strict report from public.submissions where id = p_submission for update;
  if report.user_id is null or report.status <> 'accepted'
    or exists (select 1 from public.report_reward_invalidations where submission_id = report.id)
    or not exists (
      select 1
      from public.report_reward_reviews review
      join public.issues issue on issue.id = review.issue_id
      where review.submission_id = report.id and review.issue_id = report.issue_id
        and review.reviewed_by <> report.user_id
        and issue.municipality_id = report.municipality_id
        and issue.geo_status = 'eligible_verified'
        and issue.publication_status = 'published'
    )
  then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(report.user_id::text, 711));
  if exists (select 1 from public.report_points_ledger where submission_id = report.id) then
    return;
  end if;

  local_day := date_trunc('day', report.created_at at time zone 'America/New_York');
  if (select count(*) from public.report_points_ledger
      where beneficiary = report.user_id and amount > 0
        and occurred_at >= (local_day at time zone 'America/New_York')
        and occurred_at < ((local_day + interval '1 day') at time zone 'America/New_York')) >= 10 then
    points := 0;
  elsif exists (select 1 from public.report_points_ledger where beneficiary = report.user_id and amount = 25) then
    points := 10;
  else
    points := 25;
  end if;

  insert into public.report_points_ledger (submission_id, beneficiary, occurred_at, amount)
  values (report.id, report.user_id, report.created_at, points);
end;
$$;

create or replace function public.reverse_report_reward(p_submission uuid, p_reviewer uuid, p_reason text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_reviewer is null or coalesce(length(trim(p_reason)), 0) not between 1 and 500 then
    raise exception 'A reviewer and reason are required';
  end if;

  perform 1 from public.submissions where id = p_submission for update;
  if not exists (select 1 from public.report_reward_reviews where submission_id = p_submission) then
    raise exception 'No reward approval exists for this report';
  end if;

  insert into public.report_reward_invalidations (submission_id, reviewer_id, reason)
  values (p_submission, p_reviewer, p_reason)
  on conflict (submission_id) do nothing;
  if not found then return; end if;

  insert into public.report_points_ledger (submission_id, beneficiary, occurred_at, amount, reverses_id)
  select submission_id, beneficiary, occurred_at, -amount, id
  from public.report_points_ledger
  where submission_id = p_submission and amount > 0
  on conflict (reverses_id) do nothing;

  insert into public.admin_audit_log (actor, action, object_id, reason)
  values (p_reviewer, 'reverse_report_reward', p_submission, p_reason);
end;
$$;
