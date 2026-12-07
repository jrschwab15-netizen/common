-- Lookup seeds generated from supabase/functions/_shared/report-taxonomy.ts.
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
('litter','trash_cleanliness','Litter'),
('overflowing_public_bin','trash_cleanliness','Overflowing public bin'),
('illegal_dumping','trash_cleanliness','Illegal dumping'),
('broken_glass','trash_cleanliness','Broken glass'),
('missed_public_trash_collection','trash_cleanliness','Missed public trash collection'),
('animal_waste','trash_cleanliness','Animal waste'),
('illegal_posters','trash_cleanliness','Illegal posters'),
('pothole','roads_streets','Pothole'),
('damaged_pavement','roads_streets','Damaged pavement'),
('sinkhole','roads_streets','Sinkhole'),
('road_debris','roads_streets','Road debris'),
('damaged_curb','roads_streets','Damaged curb'),
('faded_road_markings','roads_streets','Faded road markings'),
('damaged_guardrail','roads_streets','Damaged guardrail'),
('cracked_sidewalk','sidewalks_accessibility','Cracked sidewalk'),
('obstruction','sidewalks_accessibility','Obstruction'),
('damaged_ramp','sidewalks_accessibility','Damaged ramp'),
('inaccessible_crossing','sidewalks_accessibility','Inaccessible crossing'),
('uneven_pavement','sidewalks_accessibility','Uneven pavement'),
('missing_accessibility_feature','sidewalks_accessibility','Missing accessibility feature'),
('damaged_playground','parks_recreation','Damaged playground'),
('broken_bench','parks_recreation','Broken bench'),
('neglected_field','parks_recreation','Neglected field'),
('damaged_court','parks_recreation','Damaged court'),
('broken_fence','parks_recreation','Broken fence'),
('damaged_trail','parks_recreation','Damaged trail'),
('broken_drinking_fountain','parks_recreation','Broken drinking fountain'),
('public_restroom_issue','parks_recreation','Public restroom issue'),
('broken_traffic_signal','traffic_infrastructure','Broken traffic signal'),
('missing_sign','traffic_infrastructure','Missing sign'),
('damaged_sign','traffic_infrastructure','Damaged sign'),
('faded_crosswalk','traffic_infrastructure','Faded crosswalk'),
('damaged_pedestrian_signal','traffic_infrastructure','Damaged pedestrian signal'),
('obstructed_sightline','traffic_infrastructure','Obstructed sightline'),
('broken_streetlight','lighting_utilities','Broken streetlight'),
('damaged_pole','lighting_utilities','Damaged pole'),
('exposed_utility_equipment','lighting_utilities','Exposed utility equipment'),
('damaged_utility_cover','lighting_utilities','Damaged utility cover'),
('public_lighting_outage','lighting_utilities','Public lighting outage'),
('unplowed_road','snow_ice','Unplowed road'),
('untreated_public_sidewalk','snow_ice','Untreated public sidewalk'),
('blocked_crossing','snow_ice','Blocked crossing'),
('ice_buildup','snow_ice','Ice buildup'),
('plow_damage','snow_ice','Plow damage'),
('obstructed_hydrant','snow_ice','Obstructed hydrant'),
('fallen_tree','trees_vegetation','Fallen tree'),
('fallen_branch','trees_vegetation','Fallen branch'),
('overgrowth','trees_vegetation','Overgrowth'),
('damaged_public_tree','trees_vegetation','Damaged public tree'),
('invasive_vegetation','trees_vegetation','Invasive vegetation'),
('obstructed_pathway','trees_vegetation','Obstructed pathway'),
('blocked_storm_drain','water_drainage','Blocked storm drain'),
('standing_water','water_drainage','Standing water'),
('flooding','water_drainage','Flooding'),
('damaged_catch_basin','water_drainage','Damaged catch basin'),
('suspected_public_water_leak','water_drainage','Suspected public water leak'),
('drainage_erosion','water_drainage','Drainage erosion'),
('graffiti','graffiti_vandalism','Graffiti'),
('defaced_sign','graffiti_vandalism','Defaced sign'),
('vandalized_structure','graffiti_vandalism','Vandalized structure'),
('damaged_public_artwork','graffiti_vandalism','Damaged public artwork'),
('vandalized_public_property','graffiti_vandalism','Vandalized public property'),
('damaged_bus_shelter','transit_cycling','Damaged bus shelter'),
('blocked_bike_lane','transit_cycling','Blocked bike lane'),
('damaged_bike_rack','transit_cycling','Damaged bike rack'),
('damaged_transit_signage','transit_cycling','Damaged transit signage'),
('deteriorated_bike_path','transit_cycling','Deteriorated bike path'),
('damaged_public_parking_equipment','transit_cycling','Damaged public parking equipment'),
('damaged_public_building','public_facilities_environment','Damaged public building'),
('public_cemetery_maintenance','public_facilities_environment','Public cemetery maintenance'),
('abandoned_object','public_facilities_environment','Abandoned object'),
('dead_animal','public_facilities_environment','Dead animal'),
('damaged_public_infrastructure','public_facilities_environment','Damaged public infrastructure'),
('suspected_pollution','public_facilities_environment','Suspected pollution'),
('damaged_public_stairs','public_facilities_environment','Damaged public stairs'),
('other_public_issue','public_facilities_environment','Other public issue')
on conflict(slug) do update set parent_slug=excluded.parent_slug,label=excluded.label;
insert into public.report_taxonomy_legacy(original,slug) values
('Litter / public bins','litter'),
('Illegal dumping','illegal_dumping'),
('Pothole / road damage','pothole'),
('Sidewalk obstruction','obstruction'),
('Public graffiti','graffiti'),
('Park / trail maintenance','damaged_trail'),
('Signs / drains / lighting','damaged_sign'),
('Roadkill','dead_animal'),
('Stinging insects / nests','other_public_issue'),
('Other non-emergency safety hazard','other_public_issue'),
('Other public infrastructure','damaged_public_infrastructure')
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
