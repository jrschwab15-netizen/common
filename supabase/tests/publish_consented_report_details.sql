begin;
do $$
declare
  report uuid := gen_random_uuid();
  issue uuid;
  location extensions.geometry := extensions.st_setsrid(extensions.st_makepoint(-71.1234, 42.1234), 4326);
  derivative text := 'reports/' || repeat('a', 64);
begin
  insert into public.submissions(id, point, place_label, category, note, status,
    idempotency_key, claim_hash, photo_path, photo_mime, photo_bytes)
  values(report, location, 'Private place label', 'Litter / public bins', 'Public description', 'awaiting_upload',
    gen_random_uuid(), report::text, 'fixture/photo', 'image/png', 1);

  if has_function_privilege('anon', 'public.publish_consented_report_details(uuid,text)', 'execute')
    or has_function_privilege('authenticated', 'public.publish_consented_report_details(uuid,text)', 'execute')
    or not has_function_privilege('service_role', 'public.publish_consented_report_details(uuid,text)', 'execute')
  then raise exception 'Only the backend may publish consented report details'; end if;

  perform public.publish_consented_report_details(report, derivative);
  perform public.publish_consented_report_details(report, derivative);

  select issue_id into strict issue from public.submissions
  where id = report and status = 'accepted' and photo_use_acknowledged_at is not null
    and details_review_requested_at is null;
  if not exists(select 1 from public.issues where id = issue and public_details
    and public_note = 'Public description' and public_location <> 'Private place label'
    and not extensions.st_equals(public_point, location))
  then raise exception 'Publication must expose the description and approximate location'; end if;
  if (select count(*) from public.media where submission_id = report) <> 1
    or not exists(select 1 from public.media where submission_id = report and issue_id = issue
      and privacy_status = 'approved' and derivative_path = derivative)
  then raise exception 'Retries must expose exactly one sanitized photo'; end if;
end;
$$;
rollback;
