alter table public.submissions add column details_review_requested_at timestamptz;
alter table public.submissions add column details_review_outcome text
  check(details_review_outcome in ('approved','withheld'));

create function public.report_media_review_queue()
returns table(submission_id uuid,public_id uuid,category text,requested_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select s.id,i.public_id,s.category,s.details_review_requested_at
  from public.submissions s join public.issues i on i.id=s.issue_id
  where s.details_review_requested_at is not null and s.details_review_outcome is null
    and s.user_id is distinct from (select auth.uid()) and i.publication_status='published'
  order by s.details_review_requested_at,s.id limit 100;
end;
$$;

create function public.can_review_report_media(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_review_report_rewards() and exists(
    select 1 from public.submissions s join public.issues i on i.id=s.issue_id
    where s.id=p_id and s.details_review_requested_at is not null and s.details_review_outcome is null
      and s.user_id is distinct from (select auth.uid()) and i.publication_status='published'
  );
$$;

create function public.record_report_media_review(p_id uuid,p_reviewer uuid,p_decision text,p_reason text,p_derivative text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  report public.submissions;
begin
  if p_reviewer is null or p_decision is null or p_decision not in ('approved','withheld')
    or coalesce(length(trim(p_reason)),0) not between 1 and 500 then raise exception 'Review reason is required'; end if;
  select * into strict report from public.submissions where id=p_id for update;
  if report.details_review_requested_at is null or report.user_id=p_reviewer or report.status<>'accepted'
    or not exists(select 1 from public.issues where id=report.issue_id and publication_status='published')
  then raise insufficient_privilege; end if;
  if report.details_review_outcome=p_decision then return; end if;
  if report.details_review_outcome is not null then raise exception 'Report media was already reviewed'; end if;
  if p_decision='approved' then
    if p_derivative is null or p_derivative !~ '^reports/[0-9a-f]{64}$' then raise exception 'Expected a sanitized derivative'; end if;
    perform public.publish_report_details(p_id,p_derivative,false);
  else
    update public.media set privacy_status='rejected',review_reason=trim(p_reason)
    where submission_id=p_id and privacy_status='pending';
  end if;
  update public.submissions set details_review_outcome=p_decision where id=p_id;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(p_reviewer,'review_report_media',p_id,trim(p_reason),jsonb_build_object('decision',p_decision));
end;
$$;

revoke all on function public.report_media_review_queue(),public.can_review_report_media(uuid) from public,anon;
grant execute on function public.report_media_review_queue(),public.can_review_report_media(uuid) to authenticated;
revoke all on function public.record_report_media_review(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.record_report_media_review(uuid,uuid,text,text,text) to service_role;
revoke execute on function public.publish_report_details(uuid,text,boolean) from service_role;
