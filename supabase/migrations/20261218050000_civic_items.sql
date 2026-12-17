create table public.civic_threads(id uuid primary key default gen_random_uuid(),municipality_id uuid not null references public.municipalities,data_source_id uuid not null references public.data_sources,slug text unique not null,title text not null,summary text not null,published boolean not null default false);
create table public.civic_items(id uuid primary key default gen_random_uuid(),municipality_id uuid not null references public.municipalities,data_source_id uuid not null references public.data_sources,document_id uuid not null references public.civic_documents,thread_id uuid not null references public.civic_threads,body_id uuid references public.civic_bodies,
 title text not null,summary text not null,proposed_on date not null,due_on date,significance int default 1 check(significance in(1,2,3)),
 external_hold boolean default false,merged_into uuid references public.civic_items,published boolean not null default false);
create table public.civic_events(id uuid primary key default gen_random_uuid(),item_id uuid not null references public.civic_items,data_source_id uuid not null references public.data_sources,document_id uuid not null references public.civic_documents,occurred_on date not null,
 kind text check(kind in('raised','referred','studied','scheduled','adopted','funded','in_progress','completed','rejected','withdrawn','hold','resume')),
 summary text not null,source_url text not null,page integer not null check(page>0),published boolean not null default false);
create table public.civic_officials(id uuid primary key default gen_random_uuid(),municipality_id uuid not null references public.municipalities,data_source_id uuid not null references public.data_sources,user_id uuid references auth.users,name text not null,role text check(role in('board','elected')),verified boolean not null default false,unique(user_id,municipality_id));
create table public.civic_responses(id uuid primary key default gen_random_uuid(),item_id uuid not null references public.civic_items,official_id uuid references public.civic_officials,data_source_id uuid not null references public.data_sources,name text not null,body text not null check(length(body) between 1 and 5000),created_at timestamptz default now());
create table public.civic_corrections(id uuid primary key default gen_random_uuid(),municipality_id uuid not null references public.municipalities,data_source_id uuid not null references public.data_sources,description text not null,source_url text not null,created_at timestamptz default now(),published boolean not null default false);
alter table public.civic_threads enable row level security;
revoke all on public.civic_threads from anon,authenticated,public;
grant all on public.civic_threads to service_role;
grant select on public.civic_threads to anon,authenticated;
create policy read_published on public.civic_threads for select to anon,authenticated using (published);
alter table public.civic_items enable row level security;
revoke all on public.civic_items from anon,authenticated,public;
grant all on public.civic_items to service_role;
grant select on public.civic_items to anon,authenticated;
create policy read_published on public.civic_items for select to anon,authenticated using (published and merged_into is null and exists(select from public.civic_threads t where t.id=thread_id));
alter table public.civic_events enable row level security;
revoke all on public.civic_events from anon,authenticated,public;
grant all on public.civic_events to service_role;
grant select on public.civic_events to anon,authenticated;
create policy read_published on public.civic_events for select to anon,authenticated using (published and exists(select from public.civic_items i where i.id=item_id));
alter table public.civic_officials enable row level security;
revoke all on public.civic_officials from anon,authenticated,public;
grant all on public.civic_officials to service_role;
alter table public.civic_responses enable row level security;
revoke all on public.civic_responses from anon,authenticated,public;
grant all on public.civic_responses to service_role;
grant select on public.civic_responses to anon,authenticated;
create policy read_published on public.civic_responses for select to anon,authenticated using (exists(select from public.civic_items i where i.id=item_id));
alter table public.civic_corrections enable row level security;
revoke all on public.civic_corrections from anon,authenticated,public;
grant all on public.civic_corrections to service_role;
grant select on public.civic_corrections to anon,authenticated;
create policy read_published on public.civic_corrections for select to anon,authenticated using (published);

create or replace function public.civic_edit(actor_id uuid, payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare op text:=payload->>'operation';iid uuid:=(payload->>'item')::uuid;did uuid:=(payload->>'document')::uuid;pg int:=(payload->>'page')::int;
 dt date:=(payload->>'date')::date;note text:=payload->>'summary';sid uuid;tid uuid;bid uuid;thread uuid;target uuid;link text;
begin
 select d.data_source_id,d.url,m.body_id,b.municipality_id into strict sid,link,bid,tid
 from public.civic_documents d join public.civic_meetings m on m.id=d.meeting_id
 join public.civic_bodies b on b.id=m.body_id join public.municipal_sources s on s.id=m.source_id
 where d.id=did and s.review_status='approved' and d.page_count>=pg and pg>0;
 if length(trim(note))<3 or note is null then raise exception 'Summary required'; end if;
 if op='correction' then
   insert into public.civic_corrections(municipality_id,data_source_id,description,source_url,published) values(tid,sid,note,link,true) returning id into iid;
 elsif op='verify' then
   insert into public.civic_officials(municipality_id,data_source_id,user_id,name,role,verified)
   values(tid,sid,(payload->>'account')::uuid,payload->>'title',payload->>'role',true) returning id into iid;
 else
   if op='create' then
     thread:=(payload->>'thread')::uuid;
     if thread is null then
       thread:=gen_random_uuid();
       insert into public.civic_threads(id,municipality_id,data_source_id,slug,title,summary,published)
         values(thread,tid,sid,thread::text,payload->>'title',note,true);
     elsif not exists(select from public.civic_threads where id=thread and municipality_id=tid) then raise exception 'Wrong town';end if;
     insert into public.civic_items(municipality_id,data_source_id,document_id,thread_id,body_id,title,summary,proposed_on,due_on,significance,published)
       values(tid,sid,did,thread,bid,payload->>'title',note,dt,(payload->>'due')::date,coalesce((payload->>'significance')::int,1),true) returning id into iid;
     op:='raised';
   else
     perform 1 from public.civic_items where id=iid and municipality_id=tid and merged_into is null for update;
     if not found then raise exception 'Missing item';end if;
   end if;
   if op='merge' then
     target:=(payload->>'target')::uuid;
     perform 1 from public.civic_items where id=target and id<>iid and municipality_id=tid and merged_into is null for update;
     if not found then raise exception 'Invalid target';end if;
     update public.civic_events set item_id=target where item_id=iid;
     update public.civic_responses set item_id=target where item_id=iid;
     update public.civic_items set merged_into=target,published=false where id=iid;
   else
     if dt>current_date or dt<(select proposed_on from public.civic_items where id=iid) then raise exception 'Invalid date';end if;
     insert into public.civic_events(item_id,data_source_id,document_id,occurred_on,kind,summary,source_url,page,published)
       values(iid,sid,did,dt,op,note,link,pg,true);
     if op in ('hold','resume') then update public.civic_items set external_hold=(op='hold') where id=iid;end if;
   end if;
 end if;
 insert into public.admin_audit_log(actor,action,object_id,reason,detail) values(actor_id,'civic_'||op,iid,note,payload);
 return jsonb_build_object('id',iid);
end $$;
revoke all on function public.civic_edit(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.civic_edit(uuid,jsonb) to service_role;

create or replace function public.civic_response(actor_id uuid, payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare iid uuid:=(payload->>'item')::uuid;official public.civic_officials;rid uuid;sid uuid;
begin
 select o.* into strict official from public.civic_officials o join public.civic_items i using(municipality_id)
 where i.id=iid and i.published and o.verified and o.user_id=actor_id;
 rid:=gen_random_uuid();
 insert into public.data_sources(key,name,url,version,checksum,metadata) values('response:'||rid,official.name,'https://ourcommon.co/#/civic/items/'||iid,now()::text,
 encode(sha256(convert_to(payload->>'body','UTF8')),'hex'),jsonb_build_object('retrieved_at',now())) returning id into sid;
 insert into public.civic_responses(id,item_id,official_id,data_source_id,name,body) values(rid,iid,official.id,sid,official.name,payload->>'body');
 return jsonb_build_object('id',rid);
end $$;
revoke all on function public.civic_response(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.civic_response(uuid,jsonb) to service_role;

