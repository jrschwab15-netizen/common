alter table public.community_checks alter column user_id drop not null;
alter table public.community_checks add column if not exists guest_key text;
alter table public.community_checks add column if not exists footprint_only boolean not null default false;
create unique index if not exists community_checks_guest_phase on public.community_checks(issue_id,guest_key,verification_phase)
where guest_key is not null;

create or replace function public.submit_release_check(p_public_id uuid,p_user uuid,p_guest_key text,
  p_answer boolean,p_note text,p_photo_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  issue public.issues;
  phase text;
  check_id uuid;
begin
  select * into strict issue from public.issues where public_id=p_public_id and publication_status='published' for update;
  if p_answer is null or (p_user is null and coalesce(p_guest_key,'') !~ '^[a-f0-9]{64}$')
    or (p_user is not null and exists(select from public.submissions where issue_id=issue.id and user_id=p_user))
  then raise insufficient_privilege; end if;
  phase:=case when p_answer then 'fix:'||coalesce(extract(epoch from issue.reopened_at)::text,'initial')
    when issue.maintenance_status='verified_fixed' then 'recurrence:'||coalesce(extract(epoch from issue.verified_fixed_at)::text,'initial')
    else 'open:'||coalesce(extract(epoch from issue.reopened_at)::text,'initial') end;
  insert into public.community_checks(issue_id,user_id,guest_key,answer,note,private_photo_id,verification_phase,footprint_only)
  values(issue.id,p_user,case when p_user is null then p_guest_key end,p_answer,coalesce(p_note,''),p_photo_id,phase,true)
  returning id into check_id;
  return check_id;
end;
$$;
revoke all on function public.submit_release_check(uuid,uuid,text,boolean,text,uuid) from public,anon,authenticated;
grant execute on function public.submit_release_check(uuid,uuid,text,boolean,text,uuid) to service_role;

create or replace function public.verification_review_queue()
returns table(id uuid,public_id uuid,title text,answer boolean,state text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select c.id,i.public_id,i.title,c.answer,c.review_status,c.created_at
  from public.community_checks c join public.issues i on i.id=c.issue_id
  where i.publication_status='published' and c.review_status in ('pending','accepted')
    and c.user_id is distinct from (select auth.uid())
  order by (c.review_status='pending') desc,c.created_at desc,c.id limit 100;
end;
$$;

create or replace function public.can_review_verification_photo(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.can_review_report_rewards() and exists(
    select from public.community_checks c join public.issues i on i.id=c.issue_id
    where c.id=p_id and c.private_photo_id is not null and i.publication_status='published'
      and c.review_status in ('pending','accepted') and c.user_id is distinct from (select auth.uid()))
$$;

create or replace function public.review_independent_check(p_check uuid,p_decision text,p_reason text,p_source text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  evidence public.community_checks;
  issue public.issues;
  reviewer uuid := (select auth.uid());
  local_day timestamp;
  reward smallint;
  observed_at timestamptz;
  sample_unit uuid;
  sample_severity text;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_decision is null or p_decision not in ('accepted','rejected')
    or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'A review decision and reason are required'; end if;
  select * into strict evidence from public.community_checks where id=p_check for update;
  select * into strict issue from public.issues where id=evidence.issue_id for update;
  if evidence.user_id=reviewer or exists(
    select 1 from public.submissions where issue_id=issue.id and user_id=evidence.user_id
  ) then raise insufficient_privilege using message='Independent observation is required'; end if;
  if evidence.review_status=p_decision then return; end if;
  if evidence.review_status='rejected' then raise exception 'This verification was declined'; end if;
  if p_decision='accepted' and (issue.geo_status<>'eligible_verified' or issue.publication_status<>'published'
      or p_source is null or length(p_source)>1000 or trim(p_source) !~ '^https://[^[:space:]]+$')
  then raise exception 'Verified responsibility and a review evidence source are required'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(coalesce(evidence.user_id::text,evidence.guest_key),711));
  update public.community_checks set review_status=p_decision where id=evidence.id;
  if p_decision='rejected' then
    insert into public.verification_points_ledger(check_id,beneficiary,occurred_at,amount,reverses_id)
    select check_id,beneficiary,occurred_at,-amount,id from public.verification_points_ledger
    where check_id=evidence.id and amount>0 on conflict(reverses_id) do nothing;
    update public.index_issue_events set invalidated_at=now()
    where originating_check=evidence.id and invalidated_at is null;
    if evidence.answer and issue.maintenance_status='verified_fixed' and not exists(
      select 1 from public.community_checks c where c.issue_id=issue.id and c.answer and c.review_status='accepted'
        and c.created_at>=coalesce(issue.reopened_at,issue.first_reported_at)
    ) then
      update public.issues set maintenance_status=case when reopened_at is null then 'open' else 'reopened' end,
        verification_status='pending',verified_fixed_at=null where id=issue.id;
      insert into public.issue_events(issue_id,event_type,public_summary,evidence_type,public_visible)
      values(issue.id,'independent_fix_verification_withdrawn',
        'The previous independent fix verification was withdrawn pending renewed evidence.','moderator correction',true);
    elsif not evidence.answer and evidence.verification_phase like 'recurrence:%'
      and issue.maintenance_status='reopened' and issue.reopened_at=evidence.created_at then
      select max(e.occurred_at) into observed_at from public.index_issue_events e
      where e.issue_id=issue.id and e.kind='verified_fixed' and e.invalidated_at is null
        and e.occurred_at<=issue.reopened_at;
      if observed_at is not null then
        update public.issues set maintenance_status='verified_fixed',verification_status='verified',
          verified_fixed_at=observed_at,reopened_at=null where id=issue.id;
        insert into public.issue_events(issue_id,event_type,public_summary,evidence_type,public_visible)
        values(issue.id,'independent_reopen_verification_withdrawn',
          'The reopening evidence was withdrawn after review. The prior verified fix was restored.','moderator correction',true);
      end if;
    end if;
  else
    reward:=case when evidence.answer then 15 else 5 end;
    if evidence.answer and issue.reopened_at is not null and evidence.created_at<issue.reopened_at then
      raise exception 'The case reopened after this observation';
    end if;
    if not evidence.footprint_only and evidence.user_id is not null then
      local_day:=date_trunc('day',evidence.created_at at time zone 'America/New_York');
      if (select count(*) from public.verification_points_ledger where beneficiary=evidence.user_id and amount>0
        and occurred_at >= (local_day at time zone 'America/New_York')
        and occurred_at < ((local_day+interval '1 day') at time zone 'America/New_York'))>=10
      then reward:=0; end if;
      insert into public.verification_points_ledger(check_id,beneficiary,occurred_at,amount)
      values(evidence.id,evidence.user_id,evidence.created_at,reward);
    end if;

    if evidence.answer then
      observed_at:=greatest(issue.first_reported_at,evidence.created_at);
      select e.unit_id into sample_unit from public.index_issue_events e where e.issue_id=issue.id and e.unit_id is not null
      order by e.occurred_at desc,e.id limit 1;
      perform public.record_index_issue_event(issue.public_id,sample_unit,'verified_fixed',null,observed_at,trim(p_source));
      update public.index_issue_events set originating_check=evidence.id
      where issue_id=issue.id and kind='verified_fixed' and occurred_at=observed_at and originating_check is null;
      if issue.maintenance_status<>'verified_fixed' then
        update public.issues set maintenance_status='verified_fixed',verification_status='verified',
          verified_fixed_at=observed_at where id=issue.id;
        insert into public.issue_events(issue_id,event_type,public_summary,evidence_type,public_visible)
        values(issue.id,'independent_fix_verified','A moderator accepted independent evidence that this issue was fixed.',
          'community evidence review',true);
      end if;
    elsif evidence.verification_phase like 'recurrence:%' then
      if issue.maintenance_status<>'verified_fixed'
        or evidence.verification_phase is distinct from 'recurrence:'||coalesce(extract(epoch from issue.verified_fixed_at)::text,'initial')
      then raise exception 'The report is no longer in this verification episode'; end if;
      observed_at:=greatest(issue.first_reported_at,evidence.created_at);
      select e.unit_id,e.severity into sample_unit,sample_severity
      from public.index_issue_events e where e.issue_id=issue.id and e.unit_id is not null
        and e.kind in ('verified_open','verified_reopened') and e.invalidated_at is null
      order by e.occurred_at desc,e.id limit 1;
      if sample_unit is not null then
        perform public.record_index_issue_event(issue.public_id,sample_unit,'verified_reopened',sample_severity,observed_at,trim(p_source));
        update public.index_issue_events set originating_check=evidence.id
        where issue_id=issue.id and kind='verified_reopened' and occurred_at=observed_at and originating_check is null;
      end if;
      update public.issues set maintenance_status='reopened',verification_status='verified',
        reopened_at=observed_at,verified_fixed_at=null where id=issue.id;
      insert into public.issue_events(issue_id,event_type,public_summary,evidence_type,public_visible)
      values(issue.id,'independent_reopen_verified','A moderator accepted independent evidence that the issue is present again.',
        'community evidence review',true);
    end if;
  end if;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(reviewer,'review_independent_check',evidence.id,trim(p_reason),
    jsonb_build_object('decision',p_decision,'issue_id',issue.id,'source',p_source));
end;
$$;
