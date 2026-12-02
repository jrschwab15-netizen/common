alter table public.municipal_public_works_finance add column program_amounts jsonb
  check (program_amounts is null or jsonb_typeof(program_amounts)='object');

insert into public.data_sources(key,name,url,version,checksum,metadata)
values ('boston-fy2027-adopted-streets','Boston FY2027 adopted budget, Volume III, Streets Cabinet',
  'https://www.boston.gov/sites/default/files/file/2026/10/Streets_1.pdf#page=15','FY2027',
  '158560b778f87bdca81cad421633e8af7a7a18c19a636abf8241845f4216cf07',
  '{"retrieved":"2026-12-02","verified":true,"scope":"Public Works Department operating budget, excluding separate cabinet departments, external funds, and capital"}')
on conflict (key) do nothing;

insert into public.municipal_public_works_finance(municipality_id,fiscal_year,status,scope,spending_dollars,source_id,source_field,program_amounts)
select m.id,f.year,f.status,'Public Works Department operating budget',f.amount,s.id,
  'Printed page 340: Public Works Department operating budget by program',f.programs::jsonb
from public.municipalities m cross join public.data_sources s
cross join (values
  (2024,'actual',112594291,'{"Highway Field Operations":19365628,"Street Lights":11777038,"Waste Reduction":66529504}'),
  (2025,'actual',126218802,'{"Highway Field Operations":21634370,"Street Lights":10763741,"Waste Reduction":80035963}'),
  (2027,'adopted',130065375,'{"Highway Field Operations":22179470,"Street Lights":10960512,"Waste Reduction":82293138}')
) f(year,status,amount,programs)
where m.state_code='MA' and m.official_state_id='35' and m.slug='boston-ma-35' and s.key='boston-fy2027-adopted-streets'
on conflict (municipality_id,fiscal_year,status,scope) do update set spending_dollars=excluded.spending_dollars,
  source_id=excluded.source_id,source_field=excluded.source_field,program_amounts=excluded.program_amounts;
