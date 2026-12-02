begin;
do $$
declare
  moderator uuid := gen_random_uuid();
  seed public.municipalities;
  town uuid;
  frame uuid;
  cutoff date := (now() at time zone 'America/New_York')::date-1;
  source uuid;
  high_score numeric;
  low_score numeric;
begin
  select * into strict seed from public.municipalities where state_code='MA' order by id limit 1;
  source:=seed.data_source_id;
  insert into auth.users(id) values(moderator);
  insert into public.index_method_versions(version,comparison_class,methodology_source,description,allow_ranked_publication,approved_by)
  values('v2-fixture','v2 fixture','https://example.invalid/method','Fixture',true,moderator);
  for n in 1..11 loop
    insert into public.municipalities(state_code,official_state_id,name,slug,municipality_type,boundary,data_source_id,source_version)
    values('MA','fixture-'||n,'Fixture '||n,'v2-fixture-'||n,'T',seed.boundary,source,'fixture') returning id into town;
    insert into public.municipal_demographics(municipality_id,vintage,census_geoid,population,land_square_meters,population_source,area_source)
    values(town,2024,'259999'||lpad(n::text,4,'0'),10000,50000000,source,source);
    insert into public.index_sampling_frames(municipality_id,version,comparison_class,source_url,retrieved_on,license,scope,protocol,approved_by)
    values(town,'fixture','v2 fixture','https://example.invalid/inventory',cutoff,'Fixture','Common scope','Common protocol',moderator)
    returning id into frame;
    insert into public.index_condition_snapshots(frame_id,method_version,window_end,input_digest,published_by,status,score,components,effective_observations,covered_units,eligible_units)
    values(frame,'v2-fixture',cutoff,'synthetic',moderator,'RANKED',70,
      '{"condition":70,"resolution":70,"severity":70,"recurrence":70,"accessibility":70}',100,30,100);
    insert into public.municipal_public_works_finance(municipality_id,fiscal_year,status,scope,spending_dollars,source_id,source_field,comparison_scope)
    values(town,2025,'actual','Routine maintenance',n*10000,source,'Fixture','Same responsibility');
  end loop;
  select score into strict low_score from public.public_index_v2_rankings('MA') where slug='v2-fixture-1';
  select score into strict high_score from public.public_index_v2_rankings('MA') where slug='v2-fixture-11';
  if low_score<>67 or high_score<>63 then raise exception 'Expected comparable finance scores, got % and %',low_score,high_score; end if;
  delete from public.municipal_public_works_finance where municipality_id=town;
  if exists(select from public.public_index_v2_rankings('MA')) or
    (select count(*) from public.public_index_condition_rankings() where status='RANKED')<>11
  then raise exception 'Missing comparable spending must suppress v2 and retain v1'; end if;
end;
$$;
rollback;
