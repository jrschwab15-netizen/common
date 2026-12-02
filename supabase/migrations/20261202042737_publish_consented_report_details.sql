create function public.publish_consented_report_details(p_id uuid, p_derivative_path text)
returns text
language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
  target_issue uuid;
begin
  select * into strict report from public.submissions where id = p_id for update;
  if report.status not in ('awaiting_upload', 'under_review', 'accepted')
    or report.details_review_outcome = 'withheld' then
    raise exception 'Report is not available for publication';
  end if;
  if p_derivative_path is null or p_derivative_path !~ '^reports/[0-9a-f]{64}$' then
    raise exception 'Expected a sanitized report photo';
  end if;
  if report.issue_id is null then
    perform public.publish_submission(p_id);
    select * into strict report from public.submissions where id = p_id;
  end if;

  select id into strict target_issue from public.issues
  where id = report.issue_id and publication_status = 'published'
    and geo_status = 'reported_unverified'
  for update;

  update public.media
  set issue_id = target_issue, derivative_path = p_derivative_path, privacy_status = 'approved'
  where submission_id = report.id and original_path = report.photo_path;
  if not found then raise exception 'Photo is not available to publish'; end if;

  update public.issues
  set public_note = report.note, public_details = true
  where id = target_issue;
  update public.submissions
  set photo_use_acknowledged_at = coalesce(photo_use_acknowledged_at, now())
  where id = p_id;
  return 'accepted';
end;
$$;

revoke all on function public.publish_consented_report_details(uuid, text) from public, anon, authenticated;
grant execute on function public.publish_consented_report_details(uuid, text) to service_role;

revoke execute on function public.report_media_review_queue(), public.can_review_report_media(uuid) from authenticated;
revoke execute on function public.record_report_media_review(uuid, uuid, text, text, text) from service_role;
