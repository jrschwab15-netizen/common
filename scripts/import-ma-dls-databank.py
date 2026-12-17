"""Render reviewable SQL from one normalized DLS report. Never connects to a database."""
import argparse, csv, json, hashlib, datetime, decimal
from pathlib import Path
from urllib.parse import urlsplit

metrics="residential commercial industrial personal single_family_bill levy levy_limit free_cash stabilization debt bond_rating operating_budget general_government education public_works human_services culture fixed_costs assessments other_spending debt_service expenditures".split()
root=Path(__file__).resolve().parents[1]
def extract(path):
    towns={x['name'].casefold():x['slug'] for x in json.loads((root/'data/municipality-pages.json').read_text())}
    with (root/'docs/redesign/inside-95-towns.csv').open() as f:
        pilot={r['town'].casefold() for r in csv.DictReader(f)}
    found={}
    with path.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        if set(reader.fieldnames or [])-set(metrics+['town','fiscal_year']): raise ValueError("Unmapped column")
        for row in reader:
            town=row['town'].strip().casefold()
            fy=int(row['fiscal_year'])
            if not 1900<=fy<=2200: raise ValueError("Invalid year")
            for k in metrics:
                v=(row.get(k) or '').strip()
                if v in ('','N/A','-'): continue
                key=(towns[town],fy,k)
                if key in found: raise ValueError("Duplicate measure")
                if k!='bond_rating':
                    v=decimal.Decimal(v.replace('$','').replace(',',''))
                    if not v.is_finite(): raise ValueError("Invalid amount")
                found[key]=dict(slug=towns[town],fy=fy,metric=k,value=str(v),pilot=town in pilot)
    if not found: raise ValueError('Empty export')
    return sorted(found.values(),key=lambda r:not r['pilot'])

def quote(s): return "'"+s.replace("'","''")+"'"
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('csv',type=Path)
    p.add_argument('--original',type=Path,required=True)
    p.add_argument('--url',required=True)
    p.add_argument('--retrieved',type=datetime.date.fromisoformat,required=True)
    a=p.parse_args()
    u=urlsplit(a.url)
    if u.scheme!='https' or u.hostname not in ('www.mass.gov','dls-gw.dor.state.ma.us','dlsgateway.dor.state.ma.us'): raise ValueError('Official DLS URL required')
    sha=hashlib.sha256(a.original.read_bytes()).hexdigest()
    meta=json.dumps(dict(retrieved_at=str(a.retrieved),normalized_sha256=hashlib.sha256(a.csv.read_bytes()).hexdigest()))
    payload=quote(json.dumps(extract(a.csv)))
    print(f"""begin;
    with src as (insert into public.data_sources(key,name,url,version,checksum,metadata)
      values('dls:{sha}','MA DLS',{quote(a.url)},'{a.retrieved}','{sha}',{quote(meta)})
      on conflict(key) do update set metadata=excluded.metadata returning id)
    insert into public.municipal_fiscal_snapshots(municipality_id,fiscal_year,metric,amount,rating,data_source_id)
    select (select id from public.municipalities where slug=r.slug),fy,metric,
      case when metric!='bond_rating' then value::numeric end,case when metric='bond_rating' then value end,src.id
    from src cross join jsonb_to_recordset({payload}::jsonb) r(slug text,fy int,metric text,value text)
    on conflict(municipality_id,fiscal_year,metric) do update set amount=excluded.amount,rating=excluded.rating,data_source_id=excluded.data_source_id,published=false
    where municipal_fiscal_snapshots.data_source_id<>excluded.data_source_id;
    commit;""")
