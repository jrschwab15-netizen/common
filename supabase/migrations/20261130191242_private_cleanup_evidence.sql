create table public.cleanup_submissions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users,
  place_id uuid not null references public.verified_public_places,
  idempotency_key uuid not null unique,
  before_mime text not null check(before_mime in ('image/jpeg','image/png','image/webp')),
  after_mime text not null check(after_mime in ('image/jpeg','image/png','image/webp')),
  before_bytes integer not null check(before_bytes between 1 and 10485760),
  after_bytes integer not null check(after_bytes between 1 and 10485760),
  state text not null default 'uploading' check(state in ('uploading','pending','accepted','declined')),
  evidence_hash text unique,
  created_at timestamptz not null default now()
);
create table public.cleanup_points_ledger (
  id bigint generated always as identity primary key,
  cleanup_id uuid not null references public.cleanup_submissions,
  member_id uuid references auth.users on delete set null,
  occurred_at timestamptz not null,
  amount smallint not null check(amount in (-25,0,25)),
  reverses_id bigint unique references public.cleanup_points_ledger,
  created_at timestamptz not null default now(),
  check((amount<0)=(reverses_id is not null))
);
create unique index cleanup_points_base on public.cleanup_points_ledger(cleanup_id) where reverses_id is null;
create index cleanup_points_member_time on public.cleanup_points_ledger(member_id,occurred_at);
alter table public.cleanup_submissions enable row level security;
alter table public.cleanup_points_ledger enable row level security;
revoke all on public.cleanup_submissions,public.cleanup_points_ledger from public,anon,authenticated,service_role;
grant select,insert on public.cleanup_submissions to service_role;
grant update(state,evidence_hash) on public.cleanup_submissions to service_role;
grant select on public.cleanup_points_ledger to authenticated;
create policy own_cleanup_points on public.cleanup_points_ledger to authenticated
using(member_id=(select auth.uid()));

create function public.cleanup_review_queue()
returns table(id uuid,place_name text,state text,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select c.id,p.name,c.state,c.created_at from public.cleanup_submissions c
  join public.verified_public_places p on p.id=c.place_id
  where c.state in ('pending','accepted') and c.member_id<>(select auth.uid())
  order by (c.state='pending') desc,c.created_at,c.id limit 100;
end;
$$;

create function public.can_review_cleanup_evidence(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_review_report_rewards() and exists(
    select 1 from public.cleanup_submissions
    where id=p_id and state in ('pending','accepted') and member_id<>(select auth.uid())
  );
$$;

create function public.review_cleanup_submission(p_id uuid,p_decision text,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  cleanup public.cleanup_submissions;
  local_day timestamp;
  reward smallint :=25;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_decision is null or p_decision not in ('accepted','declined') or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'A decision and review reason are required'; end if;
  select * into strict cleanup from public.cleanup_submissions where id=p_id for update;
  if cleanup.member_id=(select auth.uid()) then raise insufficient_privilege; end if;
  if cleanup.state = p_decision then return; end if;
  if cleanup.state not in ('pending','accepted') or cleanup.evidence_hash is null then raise exception 'No cleanup evidence to review'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(cleanup.member_id::text,711));
  update public.cleanup_submissions set state=p_decision where id=p_id;
  if p_decision='accepted' then
    local_day:=date_trunc('day',cleanup.created_at at time zone 'America/New_York');
    if (select count(*) from public.cleanup_points_ledger where member_id=cleanup.member_id and amount>0
      and occurred_at >= (local_day at time zone 'America/New_York')
      and occurred_at < ((local_day+interval '1 day') at time zone 'America/New_York'))>=2 then reward:=0; end if;
    insert into public.cleanup_points_ledger(cleanup_id,member_id,occurred_at,amount)
    values(cleanup.id,cleanup.member_id,cleanup.created_at,reward);
  else
    insert into public.cleanup_points_ledger(cleanup_id,member_id,occurred_at,amount,reverses_id)
    select cleanup_id,member_id,occurred_at,-amount,id from public.cleanup_points_ledger
    where cleanup_id=cleanup.id and amount>0 on conflict(reverses_id) do nothing;
  end if;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values((select auth.uid()),'review_cleanup_submission',p_id,trim(p_reason),jsonb_build_object('decision',p_decision));
end;
$$;
revoke all on function public.cleanup_review_queue(),public.can_review_cleanup_evidence(uuid),public.review_cleanup_submission(uuid,text,text) from public,anon;
grant execute on function public.cleanup_review_queue(),public.can_review_cleanup_evidence(uuid),public.review_cleanup_submission(uuid,text,text) to authenticated;
grant select(id) on public.verified_public_places to service_role;

create or replace view public.community_contribution_events with (security_invoker=true) as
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
    union all select amount,occurred_at from public.cleanup_points_ledger where member_id=(select auth.uid())
  )
  select coalesce(sum(amount),0),coalesce(sum(amount) filter (
    where date_trunc('month',occurred_at at time zone 'America/New_York')=
          date_trunc('month',now() at time zone 'America/New_York')),0) from own_points;
$$;


create function public.notify_cleanup_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id is null or new.amount=0 or exists(
    select 1 from public.member_community_preferences where user_id=new.member_id and not in_app_notifications
  ) then return new; end if;
  insert into public.member_notifications(user_id,event_type,source_id,point_change)
  values(new.member_id,case when new.amount>0 then 'points_awarded' else 'points_reversed' end,
    'cleanup:'||new.id::text,new.amount)
  on conflict(user_id,event_type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_cleanup_points() from public,anon,authenticated;
create trigger notify_cleanup_points
after insert on public.cleanup_points_ledger for each row execute function public.notify_cleanup_points();
