insert into storage.buckets(id,name,public,file_size_limit) values('civic-docs','civic-docs',false,25000000);
create table public.civic_bodies(
 id uuid primary key default gen_random_uuid(), municipality_id uuid not null references public.municipalities,
 name text not null, type text not null, data_source_id uuid not null references public.data_sources, unique(municipality_id,type));
create table public.civic_meetings(
 id uuid primary key default gen_random_uuid(),body_id uuid not null references public.civic_bodies,
 source_id uuid not null references public.municipal_sources, data_source_id uuid not null references public.data_sources,
 scheduled_at timestamptz not null,status text not null check(status in ('scheduled','held','cancelled','unknown')),
 agenda_posted_at timestamptz,minutes_posted_at timestamptz,minutes_approved_at timestamptz, video_url text,
 unique(body_id,scheduled_at));
create table public.civic_documents(
 id uuid primary key default gen_random_uuid(),meeting_id uuid not null references public.civic_meetings,
 data_source_id uuid not null references public.data_sources, kind text not null,url text not null,storage_path text not null,
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),bytes bigint not null,mime text not null,
 page_count int,text_extracted text[],needs_ocr boolean not null,first_seen_at timestamptz not null default now(),last_seen_at timestamptz not null default now(),
 unique(meeting_id,kind,sha256));
create table public.civic_fetches(
 source_id uuid references public.municipal_sources, url text,etag text,last_modified text,
 data_source_id uuid not null references public.data_sources,last_success timestamptz not null default now(),primary key(source_id,url));
alter table public.civic_bodies enable row level security;
revoke all on public.civic_bodies from anon,authenticated,public;
grant all on public.civic_bodies to service_role;
alter table public.civic_meetings enable row level security;
revoke all on public.civic_meetings from anon,authenticated,public;
grant all on public.civic_meetings to service_role;
alter table public.civic_documents enable row level security;
revoke all on public.civic_documents from anon,authenticated,public;
grant all on public.civic_documents to service_role;
alter table public.civic_fetches enable row level security;
revoke all on public.civic_fetches from anon,authenticated,public;
grant all on public.civic_fetches to service_role;

-- Expose aggregates alone. No raw documents, extracted text or reviewer identities.
create view public.civic_coverage with (security_barrier=true) as
select t.id municipality_id,t.name,t.slug,
 count(distinct s.id) approved_sources,count(distinct b.id) bodies,
 count(m.id) meetings,avg((m.agenda_posted_at is not null)::int) filter(where m.id is not null) agenda_share,
 avg((m.minutes_posted_at is not null)::int) filter(where m.id is not null) minutes_share,
 percentile_cont(0.5) within group(order by extract(epoch from m.minutes_posted_at-m.scheduled_at)/86400) median_days,
 null::integer latest_fiscal_year,max(f.last_success) last_success
from public.municipalities t
left join public.municipal_sources s on s.municipality_id=t.id and s.review_status='approved'
left join public.civic_fetches f on f.source_id=s.id and s.url=f.url
left join public.civic_meetings m on m.source_id=s.id and m.scheduled_at between now()-interval '12 months' and now() and m.status<>'cancelled'
left join public.civic_bodies b on b.id=m.body_id and b.municipality_id=t.id
group by t.id;
revoke all on public.civic_coverage from public,anon,authenticated;
grant select on public.civic_coverage to anon,authenticated,service_role;
