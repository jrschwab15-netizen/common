create table public.civic_addresses(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,municipality_id uuid not null references public.municipalities,
 address text,address_hash text,code_hash text,expires_at timestamptz,verified_at timestamptz,unique(user_id,municipality_id));
create table public.civic_polls(id uuid primary key default gen_random_uuid(),municipality_id uuid not null references public.municipalities,
 item_id uuid not null references public.civic_items,question text not null,data_source_id uuid not null references public.data_sources,
 published boolean default false,ends_at timestamptz not null);
create table public.civic_poll_responses(poll_id uuid references public.civic_polls,address_hash text,choice text not null check(choice in('yes','no','unsure')),primary key(poll_id,address_hash));
alter table public.civic_addresses enable row level security;
revoke all on public.civic_addresses from anon,authenticated,public;
grant all on public.civic_addresses to service_role;
alter table public.civic_polls enable row level security;
revoke all on public.civic_polls from anon,authenticated,public;
grant all on public.civic_polls to service_role;
grant select on public.civic_polls to anon,authenticated;
create policy read_published on public.civic_polls for select to anon,authenticated using (published and public.civic_enabled_for(municipality_id,'polls_enabled') and exists(select from public.civic_items i where i.id=item_id));
alter table public.civic_poll_responses enable row level security;
revoke all on public.civic_poll_responses from anon,authenticated,public;
grant all on public.civic_poll_responses to service_role;

create view public.pulse_results with(security_barrier=true) as
select p.id,p.item_id,p.municipality_id,p.question,p.ends_at,count(r.choice) total,
 case when count(r.choice)>=50 then count(*) filter(where choice='yes') end yes,
 case when count(r.choice)>=50 then count(*) filter(where choice='no') end no,
 case when count(r.choice)>=50 then count(*) filter(where choice='unsure') end unsure
 from public.civic_polls p join public.civic_items i on i.id=p.item_id and i.published and i.merged_into is null
 join public.civic_threads t on t.id=i.thread_id and t.published left join public.civic_poll_responses r on r.poll_id=p.id
 where p.published and public.civic_enabled_for(p.municipality_id,'polls_enabled') group by p.id;
revoke all on public.pulse_results from public,anon,authenticated;
grant select on public.pulse_results to anon,authenticated;
create or replace function public.civic_vote(actor_id uuid, payload jsonb) returns jsonb language plpgsql set search_path='' as $$
begin
insert into public.civic_poll_responses(poll_id,address_hash,choice)
 select p.id,a.address_hash,payload->>'choice' from public.pulse_results p
 join public.civic_addresses a on a.municipality_id=p.municipality_id and a.user_id=actor_id and a.verified_at is not null
 where p.id=(payload->>'poll')::uuid and p.ends_at>now();
 if not found then raise exception 'Not verified or closed';end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.civic_vote(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.civic_vote(uuid,jsonb) to service_role;

grant select on public.pulse_results to service_role;
create or replace function public.mail_civic_code(actor_id uuid, payload jsonb) returns jsonb language plpgsql set search_path='' as $$
begin
update public.civic_addresses set address_hash=payload->>'hash',code_hash=payload->>'code',expires_at=now()+interval '21 days',address=null
where id=(payload->>'id')::uuid and verified_at is null and address is not null and address=payload->>'original';
if not found then raise exception 'Request changed';end if;
insert into public.admin_audit_log(actor,action,object_id,reason) values(actor_id,'postal_verification',(payload->>'id')::uuid,'Postal code issued after address review');
return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.mail_civic_code(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mail_civic_code(uuid,jsonb) to service_role;
