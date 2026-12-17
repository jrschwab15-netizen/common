-- Direct links and anonymous builds obey the same civic switch as town navigation.
create policy civic_switch on public.civic_threads as restrictive for select to anon,authenticated
using(public.civic_enabled_for(municipality_id,'civic_enabled'));
create policy score_switch on public.civic_index_snapshots as restrictive for select to anon,authenticated
using(public.civic_enabled_for(municipality_id,'civic_enabled'));
create or replace view public.pulse_results with(security_barrier=true) as
select p.id,p.item_id,p.municipality_id,p.question,p.ends_at,count(r.choice) total,
 case when count(r.choice)>=50 then count(*) filter(where choice='yes') end yes,
 case when count(r.choice)>=50 then count(*) filter(where choice='no') end no,
 case when count(r.choice)>=50 then count(*) filter(where choice='unsure') end unsure
 from public.civic_polls p join public.civic_items i on i.id=p.item_id and i.published and i.merged_into is null and i.municipality_id=p.municipality_id
 join public.civic_threads t on t.id=i.thread_id and t.published left join public.civic_poll_responses r on r.poll_id=p.id
 where p.published and public.civic_enabled_for(p.municipality_id,'polls_enabled') and public.civic_enabled_for(p.municipality_id,'civic_enabled') group by p.id;
-- Prevent role defaults in new projects from exposing service-only RPCs.
revoke execute on function public.civic_enabled_for(uuid,text) from public;
grant execute on function public.civic_enabled_for(uuid,text) to anon,authenticated,service_role;
