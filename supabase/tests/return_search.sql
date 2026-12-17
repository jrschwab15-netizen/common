begin;
insert into public.place_aliases(municipality_id,alias,alias_normalized,alias_type,source_id,review_status)
 select id,'Example Village','example village','village',data_source_id,'approved' from public.municipalities where slug='cambridge';
do $$begin
 if exists(select from public.search_places('village') where matched_alias='Example Village') then raise exception 'Alias substring';end if;
 if not exists(select from public.search_places('Example V') where matched_alias='Example Village') then raise exception 'Alias prefix';end if;
 if (select name from public.search_places('Cambridge') limit 1) is distinct from 'Cambridge' then raise exception 'Exact town';end if;
end $$;
rollback;