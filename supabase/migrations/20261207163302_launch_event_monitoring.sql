create table if not exists public.common_launch_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null check(event_name in ('report_started','report_submitted','report_verified',
    'report_forwarded','report_resolved','report_reopened','town_view','index_view','duplicate_confirmed')),
  occurred_at timestamptz not null default now()
);
alter table public.common_launch_events enable row level security;
revoke all on public.common_launch_events from public,anon,authenticated;
grant insert on public.common_launch_events to service_role;

create or replace function public.record_launch_transition()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='submissions' then
    if new.status='under_review' and old.status is distinct from new.status then
      insert into public.common_launch_events(id,event_name) values(new.id,'report_submitted') on conflict do nothing;
    end if;
  elsif tg_table_name='issue_duplicate_merges' then
    insert into public.common_launch_events(id,event_name) values(new.id,'duplicate_confirmed') on conflict do nothing;
  elsif tg_table_name='issues' then
    if new.verification_status='verified' and old.verification_status is distinct from new.verification_status then
      insert into public.common_launch_events(event_name) values('report_verified');
    end if;
    if new.routing_delivery_status='delivered' and old.routing_delivery_status is distinct from new.routing_delivery_status then
      insert into public.common_launch_events(event_name) values('report_forwarded');
    end if;
    if new.maintenance_status is distinct from old.maintenance_status and new.maintenance_status in ('verified_fixed','reopened') then
      insert into public.common_launch_events(event_name)
      values(case when new.maintenance_status='verified_fixed' then 'report_resolved' else 'report_reopened' end);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.record_launch_transition() from public,anon,authenticated;

drop trigger if exists launch_report_submitted on public.submissions;
create trigger launch_report_submitted after update of status on public.submissions
for each row execute function public.record_launch_transition();

drop trigger if exists launch_issue_lifecycle on public.issues;
create trigger launch_issue_lifecycle after update of verification_status,routing_delivery_status,maintenance_status on public.issues
for each row execute function public.record_launch_transition();

drop trigger if exists launch_duplicate_confirmed on public.issue_duplicate_merges;
create trigger launch_duplicate_confirmed after insert on public.issue_duplicate_merges
for each row execute function public.record_launch_transition();

create or replace function public.index_admin_status(p_refresh boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  status jsonb;
  last_daily timestamptz;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_refresh then perform public.refresh_report_index(); end if;
  if to_regclass('cron.job_run_details') is not null then
    execute 'select max(d.end_time) from cron.job_run_details d join cron.job j on j.jobid=d.jobid
      where j.jobname=''common-index-daily'' and d.status=''succeeded'''
      into last_daily;
  end if;
  select jsonb_build_object(
    'as_of',max(as_of),'graded',count(*) filter(where score is not null),
    'last_daily',last_daily,'retry_pending',exists(select from public.report_index_refresh_retry),
    'cohorts_without_score',count(*) filter(where reports>0 and score is null),
    'events',(select jsonb_object_agg(event_name,n) from (
      select event_name,count(*) n from public.common_launch_events where occurred_at>now()-interval '30 days' group by event_name
    ) events)
  ) into status from public.latest_report_index;
  return status;
end;
$$;
revoke all on function public.index_admin_status(boolean) from public,anon;
grant execute on function public.index_admin_status(boolean) to authenticated;

create table if not exists public.common_support_requests (
  id uuid primary key default gen_random_uuid(),
  request_type text not null check(request_type in ('support','takedown')),
  email text check(length(email)<=254),
  report_url text check(length(report_url)<=1000),
  description text not null check(length(description) between 1 and 2000),
  received_at timestamptz not null default now(),
  handled_at timestamptz
);
alter table public.common_support_requests enable row level security;
revoke all on public.common_support_requests from public,anon,authenticated;
grant insert on public.common_support_requests to service_role;

create or replace function public.review_support_requests(p_handled uuid default null)
returns setof public.common_support_requests
language plpgsql security definer set search_path='' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_handled is not null then
    update public.common_support_requests set handled_at=now() where id=p_handled and handled_at is null;
  end if;
  return query select * from public.common_support_requests where handled_at is null order by received_at,id limit 100;
end;
$$;
revoke all on function public.review_support_requests(uuid) from public,anon;
grant execute on function public.review_support_requests(uuid) to authenticated;
