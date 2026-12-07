create table if not exists public.issue_duplicate_merges (
  id uuid primary key default gen_random_uuid(),
  duplicate_id uuid not null references public.issues,
  canonical_id uuid not null references public.issues,
  merged_at timestamptz not null default now(),
  unmerged_at timestamptz,
  check (duplicate_id<>canonical_id)
);
alter table public.issue_duplicate_merges enable row level security;
revoke all on public.issue_duplicate_merges from public,anon,authenticated;
create unique index if not exists issue_duplicate_one_active
  on public.issue_duplicate_merges(duplicate_id) where unmerged_at is null;

create or replace function public.review_issue_duplicate(p_duplicate uuid,p_canonical uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare
  duplicate public.issues;
  canonical public.issues;
  previous public.issue_duplicate_merges;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Review reason is required'; end if;
  -- Serialize merge chains and lock issue rows in a consistent order.
  perform pg_advisory_xact_lock(19287,3);
  perform 1 from public.issues where public_id in (p_duplicate,p_canonical) order by id for update;
  select * into strict duplicate from public.issues where public_id=p_duplicate;

  if p_canonical is null then
    select * into strict previous from public.issue_duplicate_merges
    where duplicate_id=duplicate.id and unmerged_at is null;
    if duplicate.publication_status <> 'private' then raise exception 'Duplicate publication status changed'; end if;
    update public.issue_duplicate_merges set unmerged_at=now() where id=previous.id;
    update public.issues set publication_status='published' where id=duplicate.id;
    insert into public.admin_audit_log(actor,action,object_id,reason,detail)
    values((select auth.uid()),'unmerge_issue_duplicate',duplicate.id,trim(p_reason),jsonb_build_object('canonical_id',previous.canonical_id));
    return;
  end if;

  select * into strict canonical from public.issues where public_id=p_canonical;
  if duplicate.id=canonical.id or duplicate.municipality_id<>canonical.municipality_id
    or duplicate.publication_status<>'published' or canonical.publication_status<>'published'
    or exists(select from public.issue_duplicate_merges where canonical_id=duplicate.id and unmerged_at is null)
  then raise exception 'Both issues must be distinct published cases in the same municipality'; end if;
  insert into public.issue_duplicate_merges(duplicate_id,canonical_id) values(duplicate.id,canonical.id);
  update public.issues set publication_status='private' where id=duplicate.id;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values((select auth.uid()),'merge_issue_duplicate',duplicate.id,trim(p_reason),jsonb_build_object('canonical_id',canonical.id));
end;
$$;
revoke all on function public.review_issue_duplicate(uuid,uuid,text) from public,anon;
grant execute on function public.review_issue_duplicate(uuid,uuid,text) to authenticated;
