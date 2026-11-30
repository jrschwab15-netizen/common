create table public.member_issue_follows (
  member_id uuid references auth.users on delete cascade,
  issue_id uuid references public.issues on delete cascade,
  created_at timestamptz not null default now(),
  primary key(member_id,issue_id)
);
create index member_issue_follows_issue on public.member_issue_follows(issue_id);
alter table public.member_issue_follows enable row level security;
revoke all on public.member_issue_follows from public,anon,authenticated;

create function public.set_issue_follow(p_public_id uuid,p_follow boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  member uuid := (select auth.uid());
  target uuid;
begin
  if member is null then raise insufficient_privilege; end if;
  select i.id into strict target from public.issues i where i.public_id=p_public_id
    and i.publication_status='published';
  if p_follow then
    insert into public.member_issue_follows(member_id,issue_id) values(member,target)
    on conflict do nothing;
  else
    delete from public.member_issue_follows where member_id=member and issue_id=target;
  end if;
  return coalesce(p_follow,false);
end;
$$;

create function public.my_issue_follows()
returns table(public_id uuid,title text,maintenance_status text)
language sql stable security definer set search_path = '' as $$
  select i.public_id,i.title,i.maintenance_status
  from public.member_issue_follows f join public.issues i on i.id=f.issue_id
  where f.member_id=(select auth.uid()) and i.publication_status='published'
  order by f.created_at desc,i.id limit 100;
$$;
revoke all on function public.set_issue_follow(uuid,boolean),public.my_issue_follows() from public,anon;
grant execute on function public.set_issue_follow(uuid,boolean),public.my_issue_follows() to authenticated;

create function public.notify_public_issue_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.public_visible then return new; end if;
  if new.event_type not in ('verified_authority_delivery','verified_authority_acknowledgment',
    'authority_reported_completion','independent_fix_verified','independent_reopen_verified')
  then return new; end if;
  insert into public.member_notifications(user_id,event_type,source_id)
  select recipient.member_id,new.event_type,new.id::text
  from (
    select member_id from public.member_issue_follows where issue_id=new.issue_id
    union
    select user_id from public.submissions where issue_id=new.issue_id and user_id is not null
  ) recipient
  where not exists(select 1 from public.member_community_preferences
    where user_id=recipient.member_id and not in_app_notifications)
  on conflict(user_id,event_type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_public_issue_update() from public,anon,authenticated;
create trigger notify_public_issue_update after insert on public.issue_events
for each row execute function public.notify_public_issue_update();

create function public.record_verified_authority_update(p_public_id uuid,p_kind text,p_authority text,
  p_source text,p_occurred_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  issue public.issues;
  reviewer uuid := (select auth.uid());
  event_name text;
  summary text;
  evidence_key text;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_kind is null or p_kind not in ('delivered','acknowledged','reported_complete')
    or coalesce(length(trim(p_authority)),0) not between 2 and 120
    or p_source is null or length(p_source)>1000 or p_source !~ '^https://[^[:space:]]+$'
  then raise exception 'An authority, evidence source, and update type are required'; end if;
  select * into strict issue from public.issues where public_id=p_public_id and publication_status='published'
    and geo_status='eligible_verified' for update;
  if p_occurred_at is null or p_occurred_at<issue.first_reported_at or p_occurred_at>now() then
    raise exception 'The evidence date is outside the report timeline';
  end if;
  evidence_key:=md5(p_kind||'|'||p_source||'|'||extract(epoch from p_occurred_at)::text);
  if exists(select 1 from public.issue_events where issue_id=issue.id and private_detail->>'authority_evidence_key'=evidence_key)
  then return; end if;
  if p_kind='delivered' then
    insert into public.routing_attempts(issue_id,destination,method,payload_hash,status,attempted_at)
    values(issue.id,trim(p_authority),'verified evidence',evidence_key,'delivered',p_occurred_at);
    update public.issues set routing_delivery_status='delivered',
      agency_status=case when agency_status='none' then 'notified' else agency_status end where id=issue.id;
    event_name:='verified_authority_delivery';
    summary:='Delivery to the responsible authority was verified.';
    perform public.record_index_issue_event(p_public_id,null,'authority_receipt',null,p_occurred_at,p_source);
  else
    if not exists(select 1 from public.routing_attempts
      where issue_id=issue.id and destination=trim(p_authority) and status='delivered' and attempted_at<=p_occurred_at)
    then raise exception 'First record verified delivery to this authority'; end if;
    if p_kind='acknowledged' then
      update public.issues set agency_status=case when agency_status='closed' then 'closed' else 'acknowledged' end where id=issue.id;
      event_name:='verified_authority_acknowledgment';
      summary:='The responsible authority acknowledged the issue.';
    else
      update public.issues set agency_status='closed' where id=issue.id;
      event_name:='authority_reported_completion';
      summary:='The authority reported completion. Independent verification is recorded separately.';
    end if;
  end if;
  insert into public.issue_events(issue_id,event_type,public_summary,evidence_type,public_visible,private_detail)
  values(issue.id,event_name,summary,'reviewed authority record',true,
    jsonb_build_object('authority',trim(p_authority),'source',p_source,'occurred_at',p_occurred_at,'authority_evidence_key',evidence_key));
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values(reviewer,'record_verified_authority_update',issue.id,'Recorded a verified authority update',
    jsonb_build_object('kind',p_kind,'occurred_at',p_occurred_at,'source',p_source));
end;
$$;
revoke all on function public.record_verified_authority_update(uuid,text,text,text,timestamptz) from public,anon;
grant execute on function public.record_verified_authority_update(uuid,text,text,text,timestamptz) to authenticated;

create function public.is_following_issue(p_public_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.member_issue_follows f join public.issues i on i.id=f.issue_id
    where f.member_id=(select auth.uid()) and i.public_id=p_public_id and i.publication_status='published');
$$;
revoke all on function public.is_following_issue(uuid) from public,anon;
grant execute on function public.is_following_issue(uuid) to authenticated;
