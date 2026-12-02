insert into public.data_sources(key,name,url,version,checksum,metadata)
values ('tiger-acs2024-south-orange-crosswalk','Census TIGER South Orange 2024 municipal boundary',
  'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_ACS2024/MapServer/22/query?where=GEOID%3D%273401369274%27&outFields=GEOID&outSR=4326&returnGeometry=true&f=geojson',
  'ACS2024','c4d1c8bae1dd44e43099b0222d4667810842b5fd44b017683032b0d4c9ff6bf7',
  '{"retrieved":"2026-12-02","verified":true,"old_geoid":"3401369274","directory_geoid":"3401369270","verification":"Exact PostGIS ST_Equals; zero symmetric difference against the directory polygon"}')
on conflict (key) do nothing;

insert into public.municipal_demographics(municipality_id,vintage,census_geoid,population,land_square_meters,population_source,area_source,crosswalk_source)
select m.id,2024,'3401369274',18474,7370559,p.id,a.id,x.id
from public.municipalities m
join public.data_sources p on p.key='census-acs-b01003-2024'
join public.data_sources a on a.key='census-gazetteer-cousubs_34-2024'
join public.data_sources x on x.key='tiger-acs2024-south-orange-crosswalk'
where m.state_code='NJ' and m.official_state_id='3401369270' and m.slug='south-orange-nj-3401369270'
on conflict (municipality_id,vintage) do nothing;
