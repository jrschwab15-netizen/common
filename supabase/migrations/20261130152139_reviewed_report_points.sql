-- Publication and reward approval are separate. Existing published cases earn no automatic points.
create table public.report_reward_reviews (
  submission_id uuid primary key references public.submissions,
  issue_id uuid not null unique references public.issues,
  reviewed_by uuid not null references auth.users,
  reviewed_at timestamptz not null default now(),
  reason text not null check (length(trim(reason)) between 1 and 500)
);

create table public.report_points_ledger (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.submissions,
  beneficiary uuid references auth.users on delete set null,
  occurred_at timestamptz not null,
  policy_version integer not null default 1 check (policy_version = 1),
  amount smallint not null check (amount in (-25, -10, 0, 10, 25)),
  reverses_id bigint unique references public.report_points_ledger,
  created_at timestamptz not null default now(),
  check ((amount < 0) = (reverses_id is not null))
);

create unique index report_points_one_decision on public.report_points_ledger (submission_id)
where reverses_id is null;
create unique index report_points_first_bonus on public.report_points_ledger (beneficiary)
where amount = 25;
create index report_points_beneficiary_time on public.report_points_ledger (beneficiary, occurred_at);

alter table public.report_reward_reviews enable row level security;
alter table public.report_points_ledger enable row level security;
revoke all on public.report_reward_reviews, public.report_points_ledger from public, anon, authenticated;
grant select on public.report_points_ledger to authenticated;
grant select, insert on public.report_reward_reviews, public.report_points_ledger to service_role;
grant select, usage on sequence public.report_points_ledger_id_seq to service_role;

create policy own_report_points on public.report_points_ledger for select to authenticated
using (beneficiary = (select auth.uid()));

create function public.reconcile_report_points(p_submission uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
  local_day timestamp;
  points smallint;
begin
  select * into strict report from public.submissions where id = p_submission for update;
  if report.user_id is null or report.status <> 'accepted' or not exists (
    select 1 from public.report_reward_reviews where submission_id = report.id and issue_id = report.issue_id and reviewed_by <> report.user_id
  ) then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(report.user_id::text, 711));
  if exists (select 1 from public.report_points_ledger where submission_id = report.id) then
    return;
  end if;

  local_day := date_trunc('day', report.created_at at time zone 'America/New_York');
  if (select count(*) from public.report_points_ledger
      where beneficiary = report.user_id and amount > 0
        and occurred_at >= local_day at time zone 'America/New_York'
        and occurred_at < (local_day + interval '1 day') at time zone 'America/New_York') >= 10 then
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

create function public.approve_report_reward(p_submission uuid, p_reviewer uuid, p_reason text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
begin
  select * into strict report from public.submissions where id = p_submission for update;
  if p_reviewer = report.user_id or report.status <> 'accepted' or not exists (
    select 1 from public.issues
    where id = report.issue_id and municipality_id = report.municipality_id
      and geo_status = 'eligible_verified' and publication_status = 'published'
  ) then
    raise exception 'Report is ineligible for verified report points';
  end if;

  insert into public.report_reward_reviews (submission_id, issue_id, reviewed_by, reason)
  values (p_submission, report.issue_id, p_reviewer, p_reason)
  on conflict (submission_id) do nothing;
  if found then
    insert into public.admin_audit_log (actor, action, object_id, reason)
    values (p_reviewer, 'approve_report_reward', p_submission, p_reason);
  end if;
  perform public.reconcile_report_points(p_submission);
end;
$$;

create function public.reconcile_claimed_report_points()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  perform public.reconcile_report_points(new.id);
  return new;
end;
$$;
create trigger reconcile_claimed_report_points
after update of user_id on public.submissions
for each row when (old.user_id is null and new.user_id is not null)
execute function public.reconcile_claimed_report_points();

create function public.reverse_report_reward(p_submission uuid, p_reviewer uuid, p_reason text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_reviewer is null or coalesce(length(trim(p_reason)), 0) not between 1 and 500 then
    raise exception 'A reviewer and reason are required';
  end if;
  insert into public.report_points_ledger (submission_id, beneficiary, occurred_at, amount, reverses_id)
  select submission_id, beneficiary, occurred_at, -amount, id
  from public.report_points_ledger
  where submission_id = p_submission and amount > 0
  on conflict (reverses_id) do nothing;
  if found then
    insert into public.admin_audit_log (actor, action, object_id, reason)
    values (p_reviewer, 'reverse_report_reward', p_submission, p_reason);
  end if;
end;
$$;

revoke all on function public.approve_report_reward(uuid, uuid, text),
  public.reverse_report_reward(uuid, uuid, text), public.reconcile_report_points(uuid),
  public.reconcile_claimed_report_points() from public, anon, authenticated;
grant execute on function public.approve_report_reward(uuid, uuid, text),
  public.reverse_report_reward(uuid, uuid, text), public.reconcile_report_points(uuid),
  public.reconcile_claimed_report_points() to service_role;

create function public.my_report_points()
returns table (lifetime bigint, monthly bigint)
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(amount), 0), coalesce(sum(amount) filter (
    where date_trunc('month', occurred_at at time zone 'America/New_York') =
      date_trunc('month', now() at time zone 'America/New_York')
  ), 0)
  from public.report_points_ledger
  where beneficiary = (select auth.uid());
$$;
revoke all on function public.my_report_points() from public, anon;
grant execute on function public.my_report_points() to authenticated;
