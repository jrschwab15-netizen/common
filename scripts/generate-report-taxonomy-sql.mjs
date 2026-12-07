import {taxonomy,legacyTypes} from "../supabase/functions/_shared/report-taxonomy.ts";
const quote=value=>"'"+value.replaceAll("'","''")+"'";
const values=rows=>rows.map(row=>"("+row.map(quote).join(",")+")").join(",\n");
process.stdout.write(`-- Lookup seeds generated from supabase/functions/_shared/report-taxonomy.ts.
create table if not exists public.report_taxonomy_types (
  slug text primary key, parent_slug text not null, label text not null
);
create table if not exists public.report_taxonomy_legacy (
  original text primary key, slug text not null references public.report_taxonomy_types
);
alter table public.report_taxonomy_types enable row level security;
alter table public.report_taxonomy_legacy enable row level security;
revoke all on public.report_taxonomy_types,public.report_taxonomy_legacy from public,anon,authenticated;
insert into public.report_taxonomy_types(slug,parent_slug,label) values
${values(taxonomy.flatMap(group=>group.types.map(type=>[type.id,group.id,type.label])))}
on conflict(slug) do update set parent_slug=excluded.parent_slug,label=excluded.label;
insert into public.report_taxonomy_legacy(original,slug) values
${values(Object.entries(legacyTypes))}
on conflict(original) do update set slug=excluded.slug;

create or replace function public.report_taxonomy_slug(p_category text)
returns text language sql stable set search_path='' as $$
  select coalesce(
    (select slug from public.report_taxonomy_types where slug=p_category),
    (select slug from public.report_taxonomy_legacy where original=p_category),
    'other_public_issue'
  )
$$;
revoke all on function public.report_taxonomy_slug(text) from public,anon,authenticated;

create or replace function public.case_authority_contacts(p_public_id uuid)
returns table(id uuid,authority_name text,destination_url text,reviewed_at timestamptz)
language sql stable security definer set search_path='' as $$
  select c.id,c.authority_name,c.destination_url,c.reviewed_at
  from public.issues i join public.approved_authority_contacts c on c.municipality_id=i.municipality_id
    and (c.category=i.category or (
      public.report_taxonomy_slug(i.category)<>'other_public_issue'
      and public.report_taxonomy_slug(c.category)=public.report_taxonomy_slug(i.category)))
  where i.public_id=p_public_id and i.publication_status='published' and i.geo_status='eligible_verified'
  order by c.authority_name,c.id
$$;
`);
