create table public.public_issue_merges (
  source_issue uuid primary key references public.issues,
  canonical_issue uuid not null references public.issues,
  moderator uuid not null references auth.users,
  reason text not null check(length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  check(source_issue<>canonical_issue)
);
alter table public.public_issue_merges enable row level security;
revoke all on public.public_issue_merges from public,anon,authenticated;

create function public.merge_duplicate_issue(p_source uuid,p_canonical uuid,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  moderator uuid := (select auth.uid());
  source_issue public.issues;
  canonical public.issues;
  review record;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_source is null or p_canonical is null or p_source=p_canonical
    or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'Two different issue IDs and a reason are required'; end if;

  perform 1 from public.submissions s join public.issues i on i.id=s.issue_id
    where i.public_id=p_source order by s.id for update of s;
  perform 1 from public.issues where public_id in (p_source,p_canonical) order by id for update;
  select * into strict source_issue from public.issues where public_id=p_source;
  select * into strict canonical from public.issues where public_id=p_canonical;
  if exists(select 1 from public.public_issue_merges m where m.source_issue=source_issue.id and m.canonical_issue=canonical.id) then return; end if;
  if source_issue.publication_status<>'published' or canonical.publication_status<>'published'
    or source_issue.municipality_id is null or source_issue.municipality_id is distinct from canonical.municipality_id
    or source_issue.category<>canonical.category
    or exists(select 1 from public.public_issue_merges m where m.canonical_issue=source_issue.id)
  then raise exception 'Choose two published issues with matching municipality and category; the source cannot already be a canonical merge target'; end if;

  insert into public.public_issue_merges(source_issue,canonical_issue,moderator,reason)
  values(source_issue.id,canonical.id,moderator,trim(p_reason));
  for review in select submission_id from public.report_reward_reviews where issue_id=source_issue.id
  loop
    if coalesce((select r.enabled from public.report_reward_revisions r
      where r.submission_id=review.submission_id order by r.revision desc limit 1),false) then
      perform public.revise_report_reward(review.submission_id,false,trim(p_reason));
    else
      perform public.reverse_report_reward(review.submission_id,moderator,trim(p_reason));
    end if;
  end loop;

  insert into public.member_issue_follows(member_id,issue_id,created_at)
  select member_id,canonical.id,created_at from public.member_issue_follows where issue_id=source_issue.id
  on conflict(member_id,issue_id) do nothing;
  delete from public.member_issue_follows where issue_id=source_issue.id;

  update public.issues set publication_status='rejected' where id=source_issue.id;
  insert into public.issue_events(issue_id,event_type,public_summary,evidence_type,public_visible)
  values(canonical.id,'duplicate_merged','A duplicate case was merged into this public issue.','moderator review',true);
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(moderator,'merge_duplicate_issue',source_issue.id,trim(p_reason),jsonb_build_object('canonical_issue',canonical.id));
end;
$$;

create function public.public_issue_merge_target(p_source uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select canonical.public_id from public.public_issue_merges m
  join public.issues source on source.id=m.source_issue
  join public.issues canonical on canonical.id=m.canonical_issue
  where source.public_id=p_source and canonical.publication_status='published';
$$;
revoke all on function public.merge_duplicate_issue(uuid,uuid,text),public.public_issue_merge_target(uuid) from public,anon;
grant execute on function public.merge_duplicate_issue(uuid,uuid,text) to authenticated;
grant execute on function public.public_issue_merge_target(uuid) to anon,authenticated;

create table public.report_correction_requests (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions,
  requester uuid not null references auth.users on delete cascade,
  reason text not null check(length(trim(reason)) between 1 and 500),
  decision text check(decision in ('accepted','declined')),
  decision_reason text check(length(trim(decision_reason)) between 1 and 500),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_open_report_correction on public.report_correction_requests(submission_id,requester)
where decision is null;
alter table public.report_correction_requests enable row level security;
revoke all on public.report_correction_requests from public,anon,authenticated;

create function public.request_report_correction(p_submission uuid,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid := (select auth.uid());
begin
  if member is null or not exists(select 1 from public.submissions where id=p_submission and user_id=member)
  then raise insufficient_privilege; end if;
  if coalesce(length(trim(p_reason)),0) not between 1 and 500 then raise exception 'Enter a reason'; end if;
  insert into public.report_correction_requests(submission_id,requester,reason)
  values(p_submission,member,trim(p_reason))
  on conflict(submission_id,requester) where decision is null do nothing;
end;
$$;

create function public.report_correction_queue()
returns table(id uuid,submission_id uuid,reason text,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select r.id,r.submission_id,r.reason,r.created_at
  from public.report_correction_requests r where r.decision is null and r.requester<>(select auth.uid())
  order by r.created_at,r.id limit 100;
end;
$$;

create function public.decide_report_correction(p_id uuid,p_decision text,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare moderator uuid := (select auth.uid());
  request public.report_correction_requests;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_decision is null or p_decision not in ('accepted','declined') or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'An outcome and reason are required'; end if;
  select * into strict request from public.report_correction_requests where id=p_id for update;
  if request.requester=moderator then raise insufficient_privilege; end if;
  if request.decision=p_decision then return; end if;
  if request.decision is not null then raise exception 'This request was already decided'; end if;
  update public.report_correction_requests set decision=p_decision,decision_reason=trim(p_reason),decided_at=now() where id=p_id;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(moderator,'decide_report_correction',p_id,trim(p_reason),jsonb_build_object('decision',p_decision,'submission',request.submission_id));
end;
$$;

create function public.my_report_corrections(p_submission uuid)
returns table(id uuid,reason text,decision text,decision_reason text,created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id,r.reason,r.decision,r.decision_reason,r.created_at
  from public.report_correction_requests r where r.submission_id=p_submission and r.requester=(select auth.uid())
  order by r.created_at desc,r.id limit 20;
$$;
revoke all on function public.request_report_correction(uuid,text),public.report_correction_queue(),
  public.decide_report_correction(uuid,text,text),public.my_report_corrections(uuid) from public,anon;
grant execute on function public.request_report_correction(uuid,text),public.report_correction_queue(),
  public.decide_report_correction(uuid,text,text),public.my_report_corrections(uuid) to authenticated;
