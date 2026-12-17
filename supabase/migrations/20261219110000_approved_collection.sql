-- Owner review is the queue. No bulk approvals, production secrets or staging imports.
create table public.civic_source_runs (
 source_id uuid primary key references public.municipal_sources on delete cascade,
 checked_at timestamptz not null default now(),
 next_check timestamptz not null,
 last_collected timestamptz,
 outcome text not null check(outcome in ('collected','archived','needs_adapter','blocked','retry')),
 meetings int not null default 0, documents int not null default 0
);
alter table public.civic_source_runs enable row level security;
revoke all on public.civic_source_runs from public,anon,authenticated;
grant all on public.civic_source_runs to service_role;
grant select on public.municipal_sources to service_role;
alter table public.civic_documents add column verified_source_id uuid references public.municipal_sources;

create view public.civic_collection_queue with(security_invoker=true) as
 select s.id,s.municipality_id,s.kind,s.url,s.platform,s.reviewed_at,s.body,s.label,r.next_check
 from public.municipal_sources s left join public.civic_source_runs r on r.source_id=s.id
 where s.review_status='approved' and s.reviewer is not null and s.reviewed_at is not null
 and (r.next_check is null or r.next_check<=now() or r.checked_at<s.reviewed_at);
revoke all on public.civic_collection_queue from public,anon,authenticated;
grant select on public.civic_collection_queue to service_role;

-- A dated board listing and a readable, matching source document must agree.
-- Neither draft prose nor extracted PDF text is made public.
create view public.civic_verified_records with(security_barrier=true) as
 select distinct on (m.id,d.kind) b.municipality_id,m.id meeting_id,b.name board,m.scheduled_at,d.kind,d.url,d.first_seen_at
 from public.civic_documents d join public.civic_meetings m on m.id=d.meeting_id
 join public.civic_bodies b on b.id=m.body_id
 join public.municipal_sources s on s.id=d.verified_source_id and s.municipality_id=b.municipality_id
 join public.civic_fetches f on f.source_id=s.id and f.url=d.url and f.data_source_id=d.data_source_id
 join public.data_sources ds on ds.id=d.data_source_id and ds.checksum=d.sha256
 join public.civic_source_runs r on r.source_id=s.id
 where s.review_status='approved' and s.reviewer is not null and s.reviewed_at<=f.last_success
 and r.last_collected>=s.reviewed_at
 and d.kind in ('agenda','minutes') and d.url like 'https://%' and not d.needs_ocr
 and d.page_count>0 and d.bytes>0 and d.sha256 ~ '^[0-9a-f]{64}$'
 and m.status<>'cancelled' and m.scheduled_at between now()-interval '24 months' and now()+interval '90 days'
 order by m.id,d.kind,d.last_seen_at desc;
revoke all on public.civic_verified_records from public,anon,authenticated;

create view public.civic_effective_flags with(security_barrier=true) as
 with counts as (
 select v.municipality_id,count(distinct v.meeting_id) n,
 bool_or(v.kind='minutes' and v.scheduled_at<=now()) has_minutes
 from public.civic_verified_records v group by v.municipality_id
 ), auto as (
 select c.municipality_id,'civic_enabled'::text flag from counts c where n>=1
 union all
 select c.municipality_id,'recaps_enabled' from counts c join public.municipalities m on m.id=c.municipality_id
 where n>=2 and has_minutes and m.state_code='MA' and m.name in ('Lexington','Stoneham','Waltham','Arlington')
 )
 select municipality_id,flag,enabled,false automatic from public.civic_flags
 union all
 select a.municipality_id,a.flag,true,true from auto a
 where not exists(select from public.civic_flags f where f.flag=a.flag and
 (f.municipality_id=a.municipality_id or (f.municipality_id is null and not f.enabled)));
revoke all on public.civic_effective_flags from public,anon,authenticated;
grant select on public.civic_effective_flags to service_role,anon,authenticated;
create or replace function public.civic_enabled_for(town uuid,feature text) returns boolean language sql stable security invoker set search_path='' as $$
 with f as (select (select enabled from public.civic_effective_flags where municipality_id=town and flag=feature) local_value,
 (select enabled from public.civic_flags where municipality_id is null and flag=feature) global_value)
 select case when feature='recaps_enabled' then coalesce(local_value,false) and coalesce(global_value,true)
 else coalesce(local_value,global_value,false) end from f
$$;
create view public.civic_public_meetings with(security_barrier=true) as
 select * from public.civic_verified_records where public.civic_enabled_for(municipality_id,'civic_enabled');
create view public.civic_source_links with(security_barrier=true) as
 select s.municipality_id,s.kind,f.url,r.checked_at from public.municipal_sources s
 join public.civic_source_runs r on r.source_id=s.id
 join public.civic_fetches f on f.source_id=s.id and f.url=regexp_replace(s.url,'^http:','https:')
 where s.review_status='approved' and s.reviewer is not null and s.reviewed_at<=r.checked_at
 and f.url like 'https://%' and r.outcome in ('archived','collected')
 and not exists(select from public.civic_flags f where f.flag='civic_enabled' and not f.enabled
 and (f.municipality_id is null or f.municipality_id=s.municipality_id));
grant select on public.civic_public_meetings,public.civic_source_links to anon,authenticated,service_role;
