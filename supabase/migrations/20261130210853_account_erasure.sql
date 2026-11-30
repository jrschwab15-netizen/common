-- Reviewed decisions survive deletion without the contributor or moderator ID.
do $$
declare ref record;
begin
  for ref in
    select c.conrelid::regclass as relation,c.conname,a.attname
    from pg_constraint c join pg_class t on t.oid=c.conrelid
    join pg_attribute a on a.attrelid=t.oid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='auth.users'::regclass
      and t.relnamespace='public'::regnamespace and c.confdeltype='a'
      and t.relname in ('community_checks','geo_decisions','admin_audit_log',
        'report_reward_reviews','report_reward_invalidations','report_reward_denials',
        'index_sampling_frames','index_method_versions','index_issue_events','index_condition_snapshots',
        'founding_contributor_windows','verified_public_places','public_issue_merges',
        'cleanup_submissions','report_reward_revisions','approved_authority_contacts')
      and cardinality(c.conkey)=1
  loop
    execute format('alter table %s drop constraint %I, alter column %I drop not null,
      add constraint %I foreign key (%I) references auth.users(id) on delete set null',
      ref.relation,ref.conname,ref.attname,ref.conname,ref.attname);
  end loop;
end;
$$;

create function public.preserve_anonymous_audit() returns trigger language plpgsql
set search_path='' as $$
begin
  if tg_op='UPDATE' and pg_trigger_depth()>1 and old.actor is not null and new.actor is null
    and (to_jsonb(old)-'actor')=(to_jsonb(new)-'actor')
    and not exists(select from auth.users where id=old.actor)
  then return new; end if;
  raise exception 'History is append-only';
end;
$$;
drop trigger immutable_audit on public.admin_audit_log;
create trigger immutable_audit before update or delete on public.admin_audit_log
for each row execute function public.preserve_anonymous_audit();

create function public.erase_member_private_evidence() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  insert into public.expired_upload_objects(path,remove_after)
    select photo_path,now()+interval '3 hours' from public.submissions where user_id=old.id
    union all select 'cleanup/'||c.id||'/'||side,now()+interval '3 hours'
      from public.cleanup_submissions c cross join unnest(array['before','after']) side
      where c.member_id=old.id
    on conflict(path) do nothing;
  update public.submissions set note='',claim_revoked_at=now(),idempotency_key=gen_random_uuid()
    where user_id=old.id;
  update public.public_space_assessments set receipt_hash=gen_random_uuid()::text,
    idempotency_key=gen_random_uuid() where user_id=old.id;
  update public.community_checks set note='' where user_id=old.id;
  return old;
end;
$$;
revoke all on function public.erase_member_private_evidence() from public,anon,authenticated;
create trigger erase_member_private_evidence before delete on auth.users
for each row execute function public.erase_member_private_evidence();
