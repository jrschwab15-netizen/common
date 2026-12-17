create table public.municipal_fiscal_snapshots(
 municipality_id uuid references public.municipalities, fiscal_year integer check(fiscal_year between 1900 and 2200),
 metric text check(metric in ('residential','commercial','industrial','personal','single_family_bill','levy','levy_limit','free_cash','stabilization','debt','bond_rating','operating_budget','general_government','education','public_works','human_services','culture','fixed_costs','assessments','other_spending','debt_service','expenditures')), amount numeric, rating text,
 data_source_id uuid not null references public.data_sources,published boolean not null default false,
 primary key(municipality_id,fiscal_year,metric),check(case when metric='bond_rating' then rating is not null and amount is null else amount is not null and rating is null end));
alter table public.municipal_fiscal_snapshots enable row level security;
revoke all on public.municipal_fiscal_snapshots from anon,authenticated,public;
grant all on public.municipal_fiscal_snapshots to service_role;
grant select on public.municipal_fiscal_snapshots to anon,authenticated;
create policy read_published on public.municipal_fiscal_snapshots for select to anon,authenticated using (published);

create view public.civic_peers with(security_invoker=true) as
select m.id,m.government_form,case when d.population is null then null when d.population<10000 then 1 when d.population<25000 then 2 when d.population<50000 then 3 when d.population<100000 then 4 else 5 end band
from public.municipalities m left join lateral(select population from public.municipal_demographics where municipality_id=m.id order by vintage desc limit 1)d on true;
create view public.town_numbers with(security_invoker=true) as
with observations as (select s.*,p.band,p.government_form from public.municipal_fiscal_snapshots s join public.civic_peers p on p.id=s.municipality_id where s.published),
medians as (select band,government_form,metric,fiscal_year,percentile_cont(0.5) within group(order by amount) peer_median from observations
 group by 1,2,3,4 having count(amount)>=3)
select o.*,d.url,m.peer_median from observations o join public.data_sources d on d.id=o.data_source_id left join medians m using(band,government_form,metric,fiscal_year);
grant select on public.civic_peers,public.town_numbers to anon,authenticated,service_role;
create or replace view public.civic_coverage with (security_barrier=true) as
select t.id municipality_id,t.name,t.slug,
 count(distinct s.id) approved_sources,count(distinct b.id) bodies,
 count(m.id) meetings,avg((m.agenda_posted_at is not null)::int) filter(where m.id is not null) agenda_share,
 avg((m.minutes_posted_at is not null)::int) filter(where m.id is not null) minutes_share,
 percentile_cont(0.5) within group(order by extract(epoch from m.minutes_posted_at-m.scheduled_at)/86400) median_days,
 (select max(fiscal_year) from public.municipal_fiscal_snapshots where published and municipality_id=t.id) latest_fiscal_year,max(f.last_success) last_success
from public.municipalities t
left join public.municipal_sources s on s.municipality_id=t.id and s.review_status='approved'
left join public.civic_fetches f on f.source_id=s.id and s.url=f.url
left join public.civic_meetings m on m.source_id=s.id and m.scheduled_at between now()-interval '12 months' and now() and m.status<>'cancelled'
left join public.civic_bodies b on b.id=m.body_id and b.municipality_id=t.id
group by t.id;
