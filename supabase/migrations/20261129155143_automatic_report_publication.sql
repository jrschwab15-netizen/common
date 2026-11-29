alter table public.issues
  alter column municipality_id drop not null,
  drop constraint issues_geo_status_check,
  add constraint issues_geo_status_check check (
    geo_status in ('eligible_verified', 'uncertain_review', 'ineligible_private',
                   'emergency_redirect', 'reported_unverified')
  ),
  drop constraint issues_check,
  add constraint issues_publication_check check (
    publication_status <> 'published'
    or (geo_status = 'eligible_verified' and media_approved)
    or (geo_status = 'reported_unverified' and not media_approved)
  );

alter policy published_issues on public.issues using (
  publication_status = 'published'
  and (geo_status = 'reported_unverified' or (geo_status = 'eligible_verified' and media_approved))
);

create function public.publish_submission(p_id uuid) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
  town public.municipalities;
  new_issue_id uuid;
begin
  select * into strict report from public.submissions where id = p_id for update;
  if report.status not in ('awaiting_upload', 'under_review') or report.issue_id is not null then
    return report.status;
  end if;

  select * into town from public.municipalities
  where extensions.st_covers(boundary, report.point)
  order by official_state_id
  limit 1;

  if report.status = 'awaiting_upload' then
    insert into public.media(submission_id, original_path)
    values (report.id, report.photo_path);
  end if;

  -- The public row uses controlled text and a coarse location only.
  insert into public.issues(
    municipality_id, title, category, public_location, public_point,
    publication_status, geo_status, first_reported_at
  ) values (
    town.id, report.category, report.category,
    case when town.id is null then 'Approximate location'
         else 'Approximate location in ' || town.name end,
    extensions.st_snaptogrid(report.point, 0.005::double precision),
    'published', 'reported_unverified', report.created_at
  ) returning id into new_issue_id;

  update public.submissions
  set status = 'accepted', issue_id = new_issue_id, municipality_id = town.id
  where id = report.id;
  return 'accepted';
end;
$$;

revoke all on function public.publish_submission(uuid) from public, anon, authenticated;
grant execute on function public.publish_submission(uuid) to service_role;
