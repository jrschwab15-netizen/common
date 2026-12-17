create table public.civic_follows(
 member_id uuid references auth.users on delete cascade,kind text check(kind in ('town','thread','item','board')),
 target uuid,municipality_id uuid not null references public.municipalities,label text not null,primary key(member_id,kind,target));
create table public.civic_subscriptions(
 member_id uuid references auth.users on delete cascade,subscription_id text primary key,tier text not null check(tier in ('plus','pro')),
 active boolean not null,updated_at timestamptz default now());
create table public.civic_outbox(
 id uuid primary key default gen_random_uuid(),member_id uuid not null references auth.users on delete cascade,municipality_id uuid not null references public.municipalities,
 event_key text not null,topic text not null,path text not null,created_at timestamptz default now(),sent_at timestamptz,unique(member_id,event_key));
alter table public.civic_follows enable row level security;
revoke all on public.civic_follows from anon,authenticated,public;
grant all on public.civic_follows to service_role;
alter table public.civic_subscriptions enable row level security;
revoke all on public.civic_subscriptions from anon,authenticated,public;
grant all on public.civic_subscriptions to service_role;
alter table public.civic_outbox enable row level security;
revoke all on public.civic_outbox from anon,authenticated,public;
grant all on public.civic_outbox to service_role;

grant select on public.civic_follows,public.civic_subscriptions to authenticated;
create policy own_follows on public.civic_follows for select to authenticated using(member_id=(select auth.uid()));
create policy own_subscription on public.civic_subscriptions for select to authenticated using(member_id=(select auth.uid()));
create or replace function public.civic_follow(actor_id uuid, payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare k text:=payload->>'kind';tid uuid:=(payload->>'target')::uuid;town uuid;title text;
begin
if (payload->>'follow')::boolean is false then
 delete from public.civic_follows where member_id=actor_id and kind=k and target=tid;
 return '{"following":false}'::jsonb;
end if;
if k='town' then select id,name into strict town,title from public.municipalities where id=tid;
elsif k='thread' then select municipality_id,t.title into strict town,title from public.civic_threads t where t.id=tid and published;
elsif k='item' then select municipality_id,i.title into strict town,title from public.civic_items i where i.id=tid and published and merged_into is null;
elsif k='board' then select municipality_id,name into strict town,title from public.civic_bodies b where id=tid and exists(select from public.civic_items where body_id=tid and published);
else raise exception 'Invalid target';end if;
insert into public.civic_follows values(actor_id,k,tid,town,title) on conflict do nothing;
return '{"following":true}'::jsonb;
end $$;
revoke all on function public.civic_follow(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.civic_follow(uuid,jsonb) to service_role;

create function public.queue_civic_mail() returns trigger language plpgsql security definer set search_path='' as $$
declare town uuid; board uuid; thread uuid; item uuid; topic_name text; dest text;
begin
 if tg_table_name='issues' then
  if new.maintenance_status='verified_fixed' and old.maintenance_status is distinct from new.maintenance_status and new.publication_status='published' then
   insert into public.civic_outbox(member_id,municipality_id,event_key,topic,path)
   select f.member_id,new.municipality_id,'street:'||new.id||':'||txid_current(),'street','/issues/'||new.public_id
   from public.member_issue_follows f join public.member_community_preferences p on p.user_id=f.member_id and p.civic_alerts where f.issue_id=new.id on conflict do nothing;
  end if;
  return new;
 elsif tg_table_name='civic_publications' then
  if new.kind!='recap' then return new;end if;
  town:=new.municipality_id;topic_name:='recap';dest:='/civic/recap/'||new.id;
  select body_id into board from public.civic_meetings where id=new.meeting_id;
 elsif tg_table_name='civic_meetings' then
  if new.status!='scheduled' then return new;end if;
  board:=new.body_id;topic_name:='meeting';
  select municipality_id into town from public.civic_bodies where id=board;
  select '/town-commons/'||slug into dest from public.municipalities where id=town;
 else
  if not new.published then return new;end if;
  select i.municipality_id,i.body_id,i.thread_id,i.id into town,board,thread,item from public.civic_items i where id=new.item_id and published;
  topic_name:=case when new.kind in ('adopted','rejected','funded') then 'vote' when new.kind='scheduled' then 'meeting' else 'status' end;
  dest:='/civic/items/'||item;
 end if;
 insert into public.civic_outbox(member_id,municipality_id,event_key,topic,path)
 select distinct f.member_id,town,topic_name||':'||new.id,topic_name,dest
 from public.civic_follows f join public.member_community_preferences p on p.user_id=f.member_id and p.civic_alerts
 where f.municipality_id=town and (f.kind='town' or f.target in (board,thread,item))
 on conflict do nothing;
 return new;
end $$;
revoke all on function public.queue_civic_mail() from public,anon,authenticated;
create trigger street_follow_email after update of maintenance_status on public.issues for each row execute function public.queue_civic_mail();
create trigger follow_email after insert on public.civic_meetings for each row execute function public.queue_civic_mail();
create trigger follow_email after insert on public.civic_publications for each row execute function public.queue_civic_mail();
create trigger follow_email after insert on public.civic_events for each row execute function public.queue_civic_mail();

-- Owner verifies that payers are not a town, campaign, candidate or scored entity.
create table public.civic_billing_eligibility(
 member_id uuid primary key references auth.users on delete cascade,reviewer uuid not null references auth.users,
 reviewed_at timestamptz not null default now());
alter table public.civic_billing_eligibility enable row level security;
revoke all on public.civic_billing_eligibility from public,anon,authenticated;
grant all on public.civic_billing_eligibility to service_role;

create function public.queue_pro_alerts() returns trigger language plpgsql security definer set search_path='' as $$
declare topic_name text;town uuid;dest text;
begin
 if tg_table_name='civic_documents' then
   if new.kind<>'agenda' then return new;end if;
   select b.municipality_id,'/town-commons/'||m.slug into town,dest from public.civic_meetings mt
    join public.civic_bodies b on b.id=mt.body_id join public.municipalities m on m.id=b.municipality_id where mt.id=new.meeting_id;
   topic_name:='agenda';
 else
   if not new.published then return new;end if;
   topic_name:=case when new.title||' '||new.summary ~* 'zoning|rezoning' then 'zoning' when new.title||' '||new.summary ~* 'permit' then 'permit' end;
   if topic_name is null then return new;end if;
   town:=new.municipality_id;dest:='/civic/items/'||new.id;
 end if;
 insert into public.civic_outbox(member_id,municipality_id,event_key,topic,path)
 select f.member_id,town,topic_name||':'||new.id,topic_name,dest from public.civic_follows f
 join public.member_community_preferences p on p.user_id=f.member_id and p.civic_alerts
 where f.kind='town' and f.target=town and public.civic_enabled_for(town,'pro_enabled')
 and exists(select from public.civic_subscriptions s where s.member_id=f.member_id and s.active and s.tier='pro')
 on conflict do nothing;
 return new;
end $$;
revoke all on function public.queue_pro_alerts() from public,anon,authenticated;
create trigger agenda_alert after insert on public.civic_documents for each row execute function public.queue_pro_alerts();
create trigger pro_item_alert after insert on public.civic_items for each row execute function public.queue_pro_alerts();
