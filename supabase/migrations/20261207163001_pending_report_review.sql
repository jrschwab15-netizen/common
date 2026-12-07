-- Keep new submissions private until an independent reviewer confirms public responsibility.
alter table public.submissions add column if not exists requested_public_details boolean not null default false;

create or replace function public.pending_report_review_queue()
returns table(id uuid,category text,place_label text,note text,created_at timestamptz,requested_public_details boolean,details_only boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select s.id,s.category,s.place_label,s.note,s.created_at,s.requested_public_details,s.issue_id is not null
  from public.submissions s
  where s.user_id is distinct from (select auth.uid()) and (
    (s.status='under_review' and s.issue_id is null) or
    (s.status='accepted' and s.details_review_requested_at is not null and s.details_review_outcome is null
      and exists(select from public.issues i where i.id=s.issue_id and i.publication_status='published')))
  order by s.created_at,s.id limit 100;
end;
$$;

create or replace function public.can_review_pending_report(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.can_review_report_rewards() and exists(
    select 1 from public.pending_report_review_queue() q where q.id=p_id)
$$;

create or replace function public.moderate_pending_report(
  p_id uuid,p_reviewer uuid,p_publish boolean,p_reason text,p_source text,p_derivative text
) returns void language plpgsql security definer set search_path='' as $$
declare
  report public.submissions;
begin
  if p_reviewer is null or p_publish is null or length(trim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception 'Review decision and rationale are required';
  end if;
  select * into strict report from public.submissions where id=p_id for update;
  if report.user_id is distinct from p_reviewer and report.status='accepted'
    and report.details_review_requested_at is not null then
    perform public.record_report_media_review(p_id,p_reviewer,
      case when p_publish then 'approved' else 'withheld' end,p_reason,p_derivative);
    return;
  end if;
  if report.user_id is not distinct from p_reviewer or report.status <> 'under_review' or report.issue_id is not null then
    raise insufficient_privilege;
  end if;
  if p_publish then
    if coalesce(p_source,'') !~ '^https://[^[:space:]]+$' or length(p_source)>1000 then
      raise exception 'Official public responsibility evidence is required';
    end if;
    if p_derivative is not null and (not report.requested_public_details or p_derivative !~ '^reports/[0-9a-f]{64}$') then
      raise exception 'Public photo needs consent and a sanitized derivative';
    end if;
    if p_derivative is null then
      perform public.publish_submission(p_id);
    else
      perform public.publish_consented_report_details(p_id,p_derivative);
    end if;
    select * into strict report from public.submissions where id=p_id;
    update public.issues set geo_status='eligible_verified',media_approved=true,verification_status='verified'
    where id=report.issue_id;
  else
    update public.submissions set status='rejected' where id=p_id;
    update public.media set privacy_status='rejected',review_reason=trim(p_reason)
    where submission_id=p_id and privacy_status='pending';
  end if;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(p_reviewer,'moderate_pending_intake',p_id,trim(p_reason),jsonb_build_object('published',p_publish,'responsibility_source',p_source));
end;
$$;

revoke all on function public.pending_report_review_queue(),public.can_review_pending_report(uuid) from public,anon;
grant execute on function public.pending_report_review_queue(),public.can_review_pending_report(uuid) to authenticated;
revoke all on function public.moderate_pending_report(uuid,uuid,boolean,text,text,text) from public,anon,authenticated;
grant execute on function public.moderate_pending_report(uuid,uuid,boolean,text,text,text) to service_role;
