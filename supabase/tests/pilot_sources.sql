begin;
do $$ begin
  if (select count(*) from public.pilot_cohort_members where cohort='inside-95')<>41 then raise exception 'Bad pilot count'; end if;
end $$;
insert into public.municipal_sources(municipality_id,kind,body,url,platform,data_source_id,review_status)
select m.id,'budget','other','https://example.invalid/'||state,'unknown',m.data_source_id,state
from public.municipalities m cross join unnest(array['pending','approved','rejected']) state where m.slug='cambridge';
set local role anon;
do $$ begin
  if (select count(id) from public.municipal_sources where url like 'https://example.invalid/%')<>1
    or exists(select 1 from public.municipal_sources where review_status!='approved')
    then raise exception 'Incorrect source visibility'; end if;
  if has_function_privilege('anon','public.stage_municipal_sources(jsonb)','execute')
    or has_function_privilege('authenticated','public.review_municipal_source(uuid,uuid,text,text)','execute')
    or has_table_privilege('authenticated','public.municipal_sources','update')
    or has_table_privilege('anon','public.pilot_cohort_members','select')
    then raise exception 'Excessive public access'; end if;
end $$;
rollback;
