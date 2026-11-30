alter table public.public_space_assessments add column linked_issue_id uuid references public.issues;
alter table public.assessment_points_ledger add column canonical_report_id uuid references public.submissions;
alter table public.assessment_points_ledger drop constraint assessment_points_ledger_amount_check;
alter table public.assessment_points_ledger add constraint assessment_points_ledger_amount_check
  check(amount in (-20,-10,-5,0,5,10,20));
create index assessment_points_linked_report on public.assessment_points_ledger(canonical_report_id)
where canonical_report_id is not null;

create function public.settle_linked_assessment(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  observation public.public_space_assessments;
  report_id uuid;
  original public.report_points_ledger;
  moderator uuid;
  local_day timestamp;
  event_time timestamptz;
  proposed smallint;
  reward smallint;
  daily_cap integer;
begin
  select * into observation from public.public_space_assessments where id=p_id for update skip locked;
  if not found or observation.user_id is null or observation.review_state<>'accepted'
    or observation.sampling_unit_id is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(observation.user_id::text,711));
  if exists(select 1 from public.assessment_points_ledger where assessment_id=p_id) then return; end if;

  select l.actor into moderator from public.admin_audit_log l
  where l.object_id=p_id and l.action='review_space_assessment' and l.detail->>'decision'='accepted'
  order by l.created_at desc,l.id limit 1;
  if moderator is null or moderator=observation.user_id then return; end if;

  proposed:=case when observation.assessment_mode='positive' then 5 else 20 end;
  daily_cap:=case when observation.assessment_mode='positive' then 5 else 3 end;
  reward:=proposed;
  event_time:=observation.created_at;
  if observation.linked_issue_id is not null then
    select s.id into report_id from public.submissions s
    where s.issue_id=observation.linked_issue_id and s.user_id=observation.user_id
    order by s.created_at,s.id limit 1;

    if report_id is not null then
      select * into original from public.report_points_ledger
      where submission_id=report_id and reverses_id is null;
      if not found then return; end if;
      event_time:=original.occurred_at;
      reward:=greatest(0,proposed-original.amount);
      if exists(select 1 from public.report_reward_invalidations where submission_id=report_id)
        or exists(select 1 from public.assessment_points_ledger p where p.canonical_report_id=report_id and p.amount>0)
      then reward:=0; end if;
    end if;
  end if;

  local_day:=date_trunc('day',event_time at time zone 'America/New_York');
  if (select count(*) from public.assessment_points_ledger p
    join public.public_space_assessments a on a.id=p.assessment_id
    where p.beneficiary=observation.user_id and p.amount>0 and p.report_revision_id is null and a.assessment_mode=observation.assessment_mode
      and p.occurred_at >= (local_day at time zone 'America/New_York')
      and p.occurred_at < ((local_day+interval '1 day') at time zone 'America/New_York')) >= daily_cap
  or exists (
    select 1 from public.assessment_points_ledger p
    join public.public_space_assessments a on a.id=p.assessment_id
    where p.beneficiary=observation.user_id and a.sampling_unit_id=observation.sampling_unit_id and p.amount>0 and p.report_revision_id is null
      and abs(extract(epoch from(p.occurred_at-event_time)))<86400
  ) then reward:=0; end if;
  insert into public.assessment_points_ledger(assessment_id,beneficiary,occurred_at,amount,canonical_report_id)
  values(observation.id,observation.user_id,event_time,reward,report_id)
  on conflict(assessment_id) where reverses_id is null and report_revision_id is null do nothing;
end;
$$;
revoke all on function public.settle_linked_assessment(uuid) from public,anon,authenticated;

create or replace function public.settle_assessment_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then return new; end if;
  if old.review_state='accepted' and new.review_state='rejected' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,711));
    insert into public.assessment_points_ledger(assessment_id,beneficiary,occurred_at,amount,reverses_id,canonical_report_id)
    select p.assessment_id,p.beneficiary,p.occurred_at,-p.amount,p.id,p.canonical_report_id
    from public.assessment_points_ledger p
    where p.assessment_id=new.id and p.amount>0 and p.reverses_id is null
      and not exists(select 1 from public.assessment_points_ledger reversal where reversal.reverses_id=p.id)
      and not exists(select 1 from public.assessment_points_ledger revision
        where revision.report_revision_id=p.report_revision_id and revision.assessment_id=p.assessment_id and revision.amount<0)
      and (select coalesce(sum(payment.amount),0) from public.assessment_points_ledger payment
        where payment.assessment_id=p.assessment_id)>0
      and (p.report_revision_id is null or p.report_revision_id=(
        select max(adjustment.report_revision_id) from public.assessment_points_ledger adjustment
        where adjustment.assessment_id=p.assessment_id
      ))
    on conflict(reverses_id) do nothing;
  else
    perform public.settle_linked_assessment(new.id);
  end if;
  return new;
end;
$$;

create function public.settle_assessments_after_report()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.reverses_id is not null or new.beneficiary is null then return new; end if;
  perform public.settle_linked_assessment(a.id)
  from public.public_space_assessments a join public.submissions s on s.issue_id=a.linked_issue_id
  where s.id=new.submission_id and a.user_id=new.beneficiary and a.review_state='accepted';
  return new;
end;
$$;
revoke all on function public.settle_assessments_after_report() from public,anon,authenticated;
create trigger settle_assessments_after_report after insert on public.report_points_ledger
for each row execute function public.settle_assessments_after_report();

create function public.reverse_linked_assessments_after_report()
returns trigger language plpgsql security definer set search_path = '' as $$
declare supplement public.assessment_points_ledger;
begin
  for supplement in select * from public.assessment_points_ledger p
    where p.canonical_report_id=new.submission_id and p.amount>0 and p.reverses_id is null and p.report_revision_id is null
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(supplement.beneficiary::text,711));
    insert into public.assessment_points_ledger(assessment_id,beneficiary,occurred_at,amount,reverses_id,canonical_report_id)
    values(supplement.assessment_id,supplement.beneficiary,supplement.occurred_at,-supplement.amount,supplement.id,supplement.canonical_report_id)
    on conflict(reverses_id) do nothing;
  end loop;
  return new;
end;
$$;
revoke all on function public.reverse_linked_assessments_after_report() from public,anon,authenticated;
create trigger reverse_linked_assessments_after_report after insert on public.report_reward_invalidations
for each row execute function public.reverse_linked_assessments_after_report();

create or replace view public.community_contribution_events with (security_invoker=true) as
select 'report'::text as kind,l.submission_id as source_id,l.beneficiary as member_id,
  s.municipality_id,l.occurred_at,(l.amount+coalesce((select sum(p.amount) from public.assessment_points_ledger p where p.canonical_report_id=l.submission_id),0))::smallint as amount,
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
where l.reverses_id is null and l.canonical_report_id is null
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


create function public.assessment_review_queue_with_sources()
returns table(id uuid,town text,place_name text,place_type text,cleanliness text,maintenance text,access text,
 review_state text,created_at timestamptz,linked_public_id uuid)
language sql stable security definer set search_path = '' as $$
  select q.id,q.town,q.place_name,q.place_type,q.cleanliness,q.maintenance,q.access,q.review_state,q.created_at,i.public_id
  from public.assessment_review_queue() q
  join public.public_space_assessments a on a.id=q.id
  left join public.issues i on i.id=a.linked_issue_id and i.publication_status='published';
$$;
revoke all on function public.assessment_review_queue_with_sources() from public,anon;
grant execute on function public.assessment_review_queue_with_sources() to authenticated;

alter table public.assessment_points_ledger
  add column report_revision_id bigint references public.report_reward_revisions;
alter table public.assessment_points_ledger drop constraint assessment_points_ledger_check;
alter table public.assessment_points_ledger add constraint assessment_points_reversal_check
  check(case when report_revision_id is not null then reverses_id is null and amount<>0
    else (amount<0)=(reverses_id is not null) end);
drop index public.assessment_points_base;
create unique index assessment_points_base on public.assessment_points_ledger(assessment_id)
where reverses_id is null and report_revision_id is null;
create unique index assessment_points_report_revision on public.assessment_points_ledger(assessment_id,report_revision_id)
where report_revision_id is not null;

create function public.adjust_linked_assessments_after_report_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  supplement public.assessment_points_ledger;
  current_total bigint;
  desired_total smallint;
begin
  for supplement in select p.* from public.assessment_points_ledger p
    where p.canonical_report_id=new.submission_id and p.amount>0
      and p.reverses_id is null and p.report_revision_id is null
  loop
    select coalesce(sum(amount),0) into current_total from public.assessment_points_ledger
    where assessment_id=supplement.assessment_id;
    desired_total:=case when new.enabled and exists(
      select 1 from public.public_space_assessments where id=supplement.assessment_id and review_state='accepted'
    ) then supplement.amount else 0 end;
    if desired_total<>current_total then
      insert into public.assessment_points_ledger(assessment_id,beneficiary,occurred_at,amount,canonical_report_id,report_revision_id)
      values(supplement.assessment_id,supplement.beneficiary,supplement.occurred_at,
        desired_total-current_total,supplement.canonical_report_id,new.id)
      on conflict(assessment_id,report_revision_id) where report_revision_id is not null do nothing;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.adjust_linked_assessments_after_report_revision() from public,anon,authenticated;
create trigger adjust_linked_assessments_after_report_revision after insert on public.report_reward_revisions
for each row execute function public.adjust_linked_assessments_after_report_revision();
