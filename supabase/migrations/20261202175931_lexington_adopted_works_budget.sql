alter table public.municipal_public_works_finance add column total_operating_dollars numeric(16,2)
  check (total_operating_dollars is null or (total_operating_dollars>0 and total_operating_dollars>=spending_dollars));

insert into public.data_sources(key,name,url,version,checksum,metadata)
values ('lexington-fy2027-adopted','Lexington Final FY2027 Operating Budget Motion as Amended',
  'https://www.lexingtonma.gov/DocumentCenter/View/17995','FY2027',
  '51e08e294346f2cdd74fc0fec3bf7a7aa11dc8b326efa148e5ff261e45ed532d',
  '{"retrieved":"2026-12-02","verified":true,"adopted_on":"2026-04-27","scope":"Article 4 operating appropriation, before financing transfers"}')
on conflict (key) do nothing;

insert into public.municipal_public_works_finance(municipality_id,fiscal_year,status,scope,spending_dollars,source_id,source_field,total_operating_dollars)
select m.id,2027,'adopted','Article 4 DPW personal services and expenses, including municipal and school refuse and recycling',
  14849883,s.id,'Page 1: 3100–3500 DPW personal services and expenses. Total: pages 1–2, retain the 1100 school subtotal and exclude its component lines.',292474812
from public.municipalities m cross join public.data_sources s
where m.state_code='MA' and m.official_state_id='155' and s.key='lexington-fy2027-adopted'
on conflict (municipality_id,fiscal_year,status,scope) do update set spending_dollars=excluded.spending_dollars,
  source_id=excluded.source_id,source_field=excluded.source_field,total_operating_dollars=excluded.total_operating_dollars;
