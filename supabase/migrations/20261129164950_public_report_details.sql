alter table public.issues
  add column public_note text not null default '' check (char_length(public_note) <= 500),
  add column public_details boolean not null default false;

create function public.publish_report_details(p_id uuid, p_derivative_path text, p_publish_location boolean)
returns text
language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
  publication_status text;
begin
  select * into strict report from public.submissions where id = p_id for update;
  if report.issue_id is null then
    if not p_publish_location or report.status not in ('awaiting_upload', 'under_review') then
      raise exception 'Report is not available to publish';
    end if;
    perform public.publish_submission(p_id);
    select * into strict report from public.submissions where id = p_id;
  end if;
  select i.publication_status into publication_status
  from public.issues i
  where i.id = report.issue_id and i.geo_status = 'reported_unverified'
  for update;
  if report.status <> 'accepted' or publication_status is distinct from 'published' then
    raise exception 'Report is not available to publish';
  end if;

  update public.media
  set issue_id = report.issue_id, derivative_path = p_derivative_path, privacy_status = 'approved'
  where submission_id = report.id and original_path = report.photo_path;
  if not found then raise exception 'Photo is not available to publish'; end if;

  update public.issues
  set public_note = report.note, public_details = true,
      public_location = case when p_publish_location then report.place_label else public_location end,
      public_point = case when p_publish_location then report.point else public_point end
  where id = report.issue_id;
  return report.status;
end;
$$;

revoke all on function public.publish_report_details(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.publish_report_details(uuid, text, boolean) to service_role;
