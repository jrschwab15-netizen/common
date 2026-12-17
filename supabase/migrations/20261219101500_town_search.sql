create or replace function public.search_places(q text) returns table(id uuid,name text,slug text,county text,municipality_type text,matched_alias text) language sql stable security invoker set search_path='' as $$

with input as (
  select lower(extensions.unaccent(trim(left(q,100)))) as value
), query as (
  select regexp_replace(value, '(, *| +)(ma|nj|nc|massachusetts|new jersey|north carolina)$', '') as term,
    case substring(value from '(?:, *| +)(ma|nj|nc|massachusetts|new jersey|north carolina)$')
      when 'ma' then 'MA' when 'massachusetts' then 'MA'
      when 'nj' then 'NJ' when 'new jersey' then 'NJ'
      when 'nc' then 'NC' when 'north carolina' then 'NC'
    end as state_code
  from input
)
select m.id,m.name,m.slug,m.county,m.municipality_type,case when starts_with(lower(extensions.unaccent(m.name)),query.term) then null else a.alias end
from public.municipalities m cross join query
left join lateral(select pa.alias,pa.alias_normalized from public.place_aliases pa where pa.municipality_id=m.id and pa.review_status='approved' and starts_with(pa.alias_normalized,query.term) order by (pa.alias_normalized=query.term) desc,extensions.similarity(pa.alias_normalized,query.term) desc,pa.alias limit 1) a on true
where (query.state_code is null or m.state_code=query.state_code) and length(query.term)>=2 and (lower(extensions.unaccent(m.name)) like '%'||query.term||'%' or extensions.similarity(lower(extensions.unaccent(m.name)),query.term)>0.25 or a.alias is not null)
order by (lower(extensions.unaccent(m.name))=query.term) desc,starts_with(lower(extensions.unaccent(m.name)),query.term) desc,(m.state_code='MA') desc,(a.alias_normalized=query.term) desc nulls last,greatest(extensions.similarity(lower(extensions.unaccent(m.name)),query.term),coalesce(extensions.similarity(a.alias_normalized,query.term),0)) desc,m.name,m.slug limit 12;

$$;
