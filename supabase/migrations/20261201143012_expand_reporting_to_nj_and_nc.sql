alter table public.municipalities
  drop constraint municipalities_state_code_check,
  add constraint municipalities_state_code_check check (state_code in ('MA', 'NJ', 'NC')),
  drop constraint municipalities_municipality_type_check,
  add constraint municipalities_municipality_type_check check (
    municipality_type in ('C', 'T', 'TC', 'B', 'V', 'CO')
  );

create or replace function public.publish_submission(p_id uuid) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  report public.submissions;
  town public.municipalities;
  new_issue_id uuid;
begin
  select * into strict report from public.submissions where id = p_id for update;
  if report.status not in ('awaiting_upload', 'under_review') or report.issue_id is not null then
    return report.status;
  end if;

  select * into town from public.municipalities
  where extensions.st_covers(boundary, report.point)
  order by (municipality_type = 'CO'), state_code, official_state_id
  limit 1;

  if report.status = 'awaiting_upload' then
    insert into public.media(submission_id, original_path)
    values (report.id, report.photo_path);
  end if;

  -- The public row uses controlled text and a coarse location only.
  insert into public.issues(
    municipality_id, title, category, public_location, public_point,
    publication_status, geo_status, first_reported_at
  ) values (
    town.id, report.category, report.category,
    case when town.id is null then 'Approximate location'
         else 'Approximate location in ' || town.name end,
    extensions.st_snaptogrid(report.point, 0.005::double precision),
    'published', 'reported_unverified', report.created_at
  ) returning id into new_issue_id;

  update public.submissions
  set status = 'accepted', issue_id = new_issue_id, municipality_id = town.id
  where id = report.id;
  return 'accepted';
end;
$$;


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
select m.id,m.name,m.slug,m.county,m.municipality_type,case when lower(extensions.unaccent(m.name))=query.term then null else a.alias end
from public.municipalities m cross join query
left join lateral(select pa.alias,pa.alias_normalized from public.place_aliases pa where pa.municipality_id=m.id and pa.review_status='approved' and (pa.alias_normalized like '%'||query.term||'%' or extensions.similarity(pa.alias_normalized,query.term)>0.3) order by (pa.alias_normalized=query.term) desc,extensions.similarity(pa.alias_normalized,query.term) desc,pa.alias limit 1) a on true
where (query.state_code is null or m.state_code=query.state_code) and length(query.term)>=2 and (lower(extensions.unaccent(m.name)) like '%'||query.term||'%' or extensions.similarity(lower(extensions.unaccent(m.name)),query.term)>0.25 or a.alias is not null)
order by (lower(extensions.unaccent(m.name))=query.term) desc,(a.alias_normalized=query.term) desc nulls last,greatest(extensions.similarity(lower(extensions.unaccent(m.name)),query.term),coalesce(extensions.similarity(a.alias_normalized,query.term),0)) desc,m.name,m.slug limit 12;

$$;
