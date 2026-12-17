create function public.civic_enabled_for(town uuid,feature text) returns boolean language sql stable security invoker set search_path='' as $$
 with f as (select (select enabled from public.civic_flags where municipality_id=town and flag=feature) local_value,(select enabled from public.civic_flags where municipality_id is null and flag=feature) global_value)
 select case when feature='recaps_enabled' then coalesce(local_value,false) and coalesce(global_value,true) else coalesce(local_value,global_value,false) end from f
$$;
create table public.civic_drafts(id uuid primary key default gen_random_uuid(),meeting_id uuid not null references public.civic_meetings,
 kind text not null check(kind in('recap','explainer')),sentences jsonb not null,review_status text not null default 'pending',
 reviewer uuid references auth.users,reviewed_at timestamptz,created_at timestamptz default now());
create table public.civic_publications(id uuid primary key references public.civic_drafts,municipality_id uuid not null references public.municipalities,
 meeting_id uuid not null references public.civic_meetings,data_source_id uuid not null references public.data_sources,
 kind text not null,body_name text not null,scheduled_at timestamptz not null,minutes_approved_at timestamptz,
 sentences jsonb not null,published_at timestamptz default now());
alter table public.civic_drafts enable row level security;
revoke all on public.civic_drafts from anon,authenticated,public;
grant all on public.civic_drafts to service_role;
alter table public.civic_publications enable row level security;
revoke all on public.civic_publications from anon,authenticated,public;
grant all on public.civic_publications to service_role;
grant select on public.civic_publications to anon,authenticated;
create policy read_published on public.civic_publications for select to anon,authenticated using (public.civic_enabled_for(municipality_id,'civic_enabled') and (kind='explainer' or public.civic_enabled_for(municipality_id,'recaps_enabled')));

create function public.sync_minutes() returns trigger language plpgsql set search_path='' as $$
begin update public.civic_publications set minutes_approved_at=new.minutes_approved_at where meeting_id=new.id; return new; end $$;
create trigger sync_minutes after update of minutes_approved_at on public.civic_meetings for each row execute function public.sync_minutes();
create or replace function public.civic_review_draft(actor_id uuid, payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare d public.civic_drafts;m public.civic_meetings;b public.civic_bodies;decision text:=payload->>'decision';
begin
select * into strict d from public.civic_drafts where id=(payload->>'id')::uuid and review_status='pending' for update;
 if decision='approved' then
  select * into strict m from public.civic_meetings where id=d.meeting_id;
  select * into strict b from public.civic_bodies where id=m.body_id;
  if not public.civic_enabled_for(b.municipality_id,'civic_enabled') or (d.kind='recap' and not public.civic_enabled_for(b.municipality_id,'recaps_enabled')) then raise exception 'Disabled';end if;
  insert into public.civic_publications(id,municipality_id,meeting_id,data_source_id,kind,body_name,scheduled_at,minutes_approved_at,sentences)
   values(d.id,b.municipality_id,m.id,m.data_source_id,d.kind,b.name,m.scheduled_at,m.minutes_approved_at,payload->'sentences');
 elsif decision!='rejected' then raise exception 'Bad decision';end if;
 update public.civic_drafts set review_status=decision,reviewer=actor_id,reviewed_at=now() where id=d.id;
 insert into public.admin_audit_log(actor,action,object_id,reason) values(actor_id,'draft_'||decision,d.id,'Civic editorial review');
 return jsonb_build_object('id',d.id);
end $$;
revoke all on function public.civic_review_draft(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.civic_review_draft(uuid,jsonb) to service_role;

