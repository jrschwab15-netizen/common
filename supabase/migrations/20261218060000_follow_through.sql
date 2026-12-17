create table public.civic_index_snapshots(
 municipality_id uuid references public.municipalities,as_of date,primary key(municipality_id,as_of),
 status text not null check(status in('INSUFFICIENT_DATA','PARTIAL_DATA','PROVISIONAL','RANKED')),
 score numeric check(score between 0 and 100),streets numeric check(streets between 0 and 100),
 overall numeric generated always as ((score+streets)/2) stored,
 components jsonb not null,evidence jsonb not null,data_source_id uuid not null references public.data_sources,
 published boolean not null default false,
 check(score is null or (status in ('PROVISIONAL','RANKED') and (evidence->>'methodologyApproved')::boolean is true)),
 check(status<>'RANKED' or (score is not null and (evidence->>'peerGroupApproved')::boolean is true)));
alter table public.civic_index_snapshots enable row level security;
revoke all on public.civic_index_snapshots from anon,authenticated,public;
grant all on public.civic_index_snapshots to service_role;
grant select on public.civic_index_snapshots to anon,authenticated;
create policy read_published on public.civic_index_snapshots for select to anon,authenticated using (published);

create view public.follow_through with(security_invoker=true) as
with eligible as (
select s.*,p.band,p.government_form,m.name,
 case when s.status='RANKED' and p.band is not null and p.government_form is not null and m.name not in ('Cambridge','Boston') then true else false end eligible
from public.civic_index_snapshots s join public.civic_peers p on p.id=s.municipality_id join public.municipalities m on m.id=p.id where published)
select *,case when eligible and count(*) over peers>1 then rank() over(partition by as_of,band,government_form,eligible order by score desc) end peer_rank
from eligible window peers as (partition by as_of,band,government_form,eligible);
grant select on public.follow_through to anon,authenticated,service_role;
