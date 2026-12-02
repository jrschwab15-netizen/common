create table public.municipal_public_works_finance (
  municipality_id uuid references public.municipalities on delete cascade,
  fiscal_year smallint not null,
  status text not null check (status in ('actual','adopted','recommended')),
  scope text not null,
  spending_dollars numeric(16,2) not null check (spending_dollars >= 0),
  source_id uuid not null references public.data_sources,
  source_field text not null,
  primary key (municipality_id,fiscal_year,status,scope)
);

alter table public.municipal_public_works_finance enable row level security;
revoke all on public.municipal_public_works_finance from public, anon, authenticated;
grant select on public.municipal_public_works_finance to anon, authenticated;
create policy municipal_works_finance_public_read on public.municipal_public_works_finance
  for select to anon, authenticated using (true);

insert into public.data_sources(key,name,url,version,checksum,metadata)
values ('lexington-fy2027-budget-book','Lexington FY2027 budget book',
  'https://www.lexingtonma.gov/DocumentCenter/View/16495/FY2027-Budget-Brown-Book-','FY2027',
  'abbba5d744d0e405f6c5727687fa85b92b8d2c32732ea81bddcc4687145052b4',
  '{"retrieved":"2026-12-02","verified":true,"scope":"General Fund DPW programs 3100–3500"}')
on conflict (key) do nothing;

insert into public.municipal_public_works_finance(municipality_id,fiscal_year,status,scope,spending_dollars,source_id,source_field)
select m.id,f.year,f.status,'General Fund DPW programs 3100–3500',f.amount,s.id,
  'Appropriation Summary, Total 3100–3500 DPW General Fund, PDF page 96'
from public.municipalities m cross join public.data_sources s
cross join (values (2024,'actual',11560421),(2025,'actual',13183377),(2027,'recommended',14740639)) f(year,status,amount)
where m.state_code='MA' and m.official_state_id='155' and m.slug='lexington-ma-155'
  and s.key='lexington-fy2027-budget-book'
on conflict (municipality_id,fiscal_year,status,scope) do update
set spending_dollars=excluded.spending_dollars,source_id=excluded.source_id,source_field=excluded.source_field;
