with fixture_source as (
  insert into public.data_sources(key,name,url,version,checksum,metadata)
  values('local-fixture','Local fixture','https://example.invalid','test','fixture','{}') returning id
 )
 insert into public.municipalities(state_code,official_state_id,name,slug,municipality_type,boundary,data_source_id,source_version)
 select 'MA',i::text,case when i=1 then 'Cambridge' else 'Fixture '||i end,
 case when i=1 then 'cambridge' else 'fixture-'||i end,'T',
 extensions.st_multi(extensions.st_makeenvelope(-72,41,-70,43,4326)),source.id,'fixture'
 from fixture_source source cross join generate_series(1,351) i;
