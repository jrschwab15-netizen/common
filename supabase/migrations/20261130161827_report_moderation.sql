-- A moderator capability is managed server-side in auth.users app_metadata.
create function public.can_review_report_rewards()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users where id = (select auth.uid())
      and raw_app_meta_data ->> 'report_reward_moderator' = 'true'
  );
$$;

create table public.report_reward_denials (
  submission_id uuid primary key references public.submissions,
  moderator_id uuid not null references auth.users,
  reason text not null check (length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);
alter table public.report_reward_denials enable row level security;
revoke all on public.report_reward_denials from public, anon, authenticated, service_role;

create function public.report_reward_review_queue()
returns table (submission_id uuid, public_id uuid, category text, town text,
  location text, submitted_at timestamptz, review_state text, decision_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Report review permission is required';
  end if;

  return query
    select s.id, i.public_id, s.category, m.name, i.public_location, s.created_at,
      case when invalidation.submission_id is not null then 'revoked'
           when denial.submission_id is not null then 'denied'
           when review.submission_id is not null then 'approved'
           else 'pending' end,
      coalesce(invalidation.reason, denial.reason, review.reason)
    from public.submissions s
    join public.issues i on i.id = s.issue_id and i.municipality_id = s.municipality_id
    join public.municipalities m on m.id = s.municipality_id
    left join public.report_reward_reviews review on review.submission_id = s.id
    left join public.report_reward_invalidations invalidation on invalidation.submission_id = s.id
    left join public.report_reward_denials denial on denial.submission_id = s.id
    where s.status = 'accepted' and i.publication_status = 'published'
      and i.geo_status in ('reported_unverified', 'eligible_verified')
      and (s.user_id is null or s.user_id <> (select auth.uid()))
    order by s.created_at desc, s.id
    limit 100;
end;
$$;

create function public.moderate_report_reward(
  p_submission uuid, p_action text, p_reason text, p_source text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  moderator uuid := (select auth.uid());
  report public.submissions;
  public_issue public.issues;
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Report review permission is required';
  end if;
  if coalesce(length(trim(p_reason)), 0) not between 1 and 500 then
    raise exception 'Enter a review reason of up to 500 characters';
  end if;

  select * into strict report from public.submissions where id = p_submission for update;
  if report.user_id = moderator then
    raise insufficient_privilege using message = 'Independent review is required';
  end if;

  if p_action = 'revoke' then
    perform public.reverse_report_reward(report.id, moderator, trim(p_reason));
    return;
  end if;
  if p_action = 'deny' then
    if report.status <> 'accepted' or report.issue_id is null then
      raise exception 'Only published reports can be reviewed for rewards';
    end if;
    if exists (select 1 from public.report_reward_reviews where submission_id = report.id) then
      raise exception 'Revoke the existing reward approval';
    end if;
    insert into public.report_reward_denials (submission_id, moderator_id, reason)
    values (report.id, moderator, trim(p_reason))
    on conflict (submission_id) do nothing;
    if found then
      insert into public.admin_audit_log (actor, action, object_id, reason)
      values (moderator, 'deny_report_reward', report.id, trim(p_reason));
    end if;
    return;
  end if;
  if p_action is distinct from 'approve' then raise exception 'Invalid review action'; end if;
  if coalesce(length(trim(p_source)), 0) not between 10 and 1000
    or p_source !~ '^https://[^[:space:]]+$' then
    raise exception 'Enter the official maintenance responsibility source URL';
  end if;

  select * into strict public_issue from public.issues where id = report.issue_id for update;
  if report.status <> 'accepted' or report.municipality_id is null
    or public_issue.municipality_id is distinct from report.municipality_id
    or public_issue.publication_status <> 'published'
    or public_issue.geo_status not in ('reported_unverified', 'eligible_verified')
    or not exists (
      select 1 from public.media
      where submission_id = report.id and issue_id = public_issue.id
        and privacy_status = 'approved' and derivative_path is not null
    )
  then
    raise exception 'The report needs a confirmed town and an approved photograph';
  end if;
  if exists (select 1 from public.report_reward_denials where submission_id = report.id) then
    raise exception 'A denied reward requires a separate reconsideration review';
  end if;
  if exists (select 1 from public.report_reward_invalidations where submission_id = report.id) then
    raise exception 'A revoked reward requires a separate reinstatement review';
  end if;
  if exists (select 1 from public.report_reward_reviews where submission_id = report.id) then
    return;
  end if;

  update public.issues set geo_status = 'eligible_verified', media_approved = true
  where id = public_issue.id;

  insert into public.geo_decisions (submission_id, status, rule, reviewer_id, override_reason)
  values (report.id, 'eligible_verified', 'Moderator confirmed public maintenance responsibility.',
    moderator, trim(p_source));

  perform public.approve_report_reward(report.id, moderator, trim(p_reason));
end;
$$;

revoke all on function public.can_review_report_rewards(), public.report_reward_review_queue(),
  public.moderate_report_reward(uuid, text, text, text) from public, anon;
grant execute on function public.can_review_report_rewards(), public.report_reward_review_queue(),
  public.moderate_report_reward(uuid, text, text, text) to authenticated;
