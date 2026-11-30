create table public.expired_upload_objects (
  path text primary key,
  remove_after timestamptz not null
);
alter table public.expired_upload_objects enable row level security;
revoke all on public.expired_upload_objects from public,anon,authenticated;
grant select,insert,delete on public.expired_upload_objects to service_role;

create function public.collect_expired_uploads() returns void
language sql security invoker set search_path='' as $$
  with candidates as (
    select id from public.submissions
    where status='awaiting_upload' and issue_id is null
      and created_at <= now()-interval '24 hours'
      and photo_path=id::text||'/original'
    order by created_at,id limit 100 for update skip locked
  ), removed as (
    delete from public.submissions s using candidates c
    where s.id=c.id returning s.photo_path
  )
  insert into public.expired_upload_objects(path,remove_after)
  select photo_path,now()+interval '3 hours' from removed;
$$;
revoke all on function public.collect_expired_uploads() from public,anon,authenticated;
grant execute on function public.collect_expired_uploads() to service_role;
