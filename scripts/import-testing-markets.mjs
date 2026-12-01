import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

const service = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer";
const dryRun = process.argv.includes("--dry-run");

async function query(layer, parameters) {
  const response = await fetch(`${service}/${layer}/query?${new URLSearchParams(parameters)}`, {
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw Error(`TIGERweb layer ${layer}: HTTP ${response.status}`);
  const data = await response.json();
  if (data.error) {
    throw Error(`Incomplete TIGERweb response for layer ${layer}`);
  }
  return data;
}

async function boundaries(layer, state, expectedCount, outFields) {
  const where = `STATE='${state}'`;
  const filter = layer === 22 ? where + " AND COUSUB <> '00000'" : where;
  const { count } = await query(layer, { where: filter, f: "json", returnCountOnly: "true" });
  if (count !== expectedCount) {
    throw Error(`Unexpected layer ${layer} / state ${state} count: ${count}`);
  }
  const features = [];
  for (let offset = 0; offset < count; offset += 25) {
    const page = await query(layer, {
      where: filter, f: "geojson", outFields, outSR: "4326",
      orderByFields: "GEOID", resultOffset: String(offset), resultRecordCount: "25",
      returnGeometry: "true",
    });
    features.push(...page.features);
  }
  const idLength = { 22: 10, 28: 7, 82: 5 }[layer];
  const ids = features.map(feature => feature.properties.GEOID);
  if (features.length !== count || new Set(ids).size !== count ||
      ids.some(id => typeof id !== "string" || !id.startsWith(state) ||
        id.length !== idLength || !/^\d+$/.test(id))) {
    throw Error(`Incomplete or invalid GEOIDs for layer ${layer} / state ${state}`);
  }
  return features;
}

const [nj, njCounties, ncPlaces, ncCounties] = await Promise.all([
  boundaries(22, "34", 564, "GEOID,NAME,BASENAME,COUNTY,LSADC"),
  boundaries(82, "34", 21, "GEOID,NAME,BASENAME,COUNTY"),
  boundaries(28, "37", 552, "GEOID,NAME,BASENAME,LSADC"),
  boundaries(82, "37", 100, "GEOID,NAME,BASENAME"),
]);
const njCountyNames = new Map(njCounties.map(({ properties }) => [properties.COUNTY, properties.BASENAME]));
const municipalityTypes = { "00": "T", "21": "B", "25": "C", "43": "T", "44": "TC", "47": "V" };

function marketRows(features, state, layer) {
  return features.map(({ properties, geometry }) => {
    const { GEOID, NAME, BASENAME, COUNTY, LSADC } = properties;
    const type = layer === 82 ? "CO" : municipalityTypes[LSADC];
    const county = state === "NJ" && layer !== 82 ? njCountyNames.get(COUNTY) : null;
    if (!type || !BASENAME || county === undefined ||
        !["Polygon", "MultiPolygon"].includes(geometry?.type) || !geometry.coordinates.length) {
      throw Error(`Invalid TIGERweb feature ${GEOID}: ${NAME}`);
    }
    return { id: GEOID, name: layer === 82 ? NAME : BASENAME, type, county, geometry };
  });
}

const datasets = [
  { state: "NJ", layer: 22, rows: marketRows(nj, "NJ", 22) },
  { state: "NJ", layer: 82, rows: marketRows(njCounties, "NJ", 82) },
  { state: "NC", layer: 28, rows: marketRows(ncPlaces, "NC", 28) },
  { state: "NC", layer: 82, rows: marketRows(ncCounties, "NC", 82) },
];
const literal = value => `'${value.replaceAll("'", "''")}'`;
const statements = ["begin;", "set local statement_timeout = '10min';"];

for (const { state, layer, rows } of datasets) {
  const response = await fetch(`${service}/${layer}?f=json`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw Error(`Cannot read TIGERweb metadata for layer ${layer}`);
  const { description, copyrightText } = await response.json();
  const vintage = description?.match(/([A-Z][a-z]+ \d{1,2}, \d{4}) vintage/)?.[1];
  if (!vintage || !copyrightText?.includes("U.S. Census Bureau")) {
    throw Error(`Unrecognized TIGERweb source metadata for layer ${layer}`);
  }
  const version = new Date(vintage).toISOString().slice(0, 10);
  const key = `tigerweb-${state.toLowerCase()}-${layer}`;
  const checksum = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  console.log(`${state} / layer ${layer}: ${rows.length} boundaries, ${version}, SHA-256 ${checksum}`);
  const metadata = { agency: "U.S. Census Bureau", layer, feature_count: rows.length, crs: "EPSG:4326" };
  statements.push(`
insert into public.data_sources(key,name,url,version,checksum,metadata)
values (${literal(key)}, 'U.S. Census Bureau TIGERweb', ${literal(`${service}/${layer}`)},
  ${literal(version)}, ${literal(checksum)}, ${literal(JSON.stringify(metadata))}::jsonb)
on conflict(key) do update set url=excluded.url, version=excluded.version,
  checksum=excluded.checksum, metadata=excluded.metadata;`);
  for (let offset = 0; offset < rows.length; offset += 25) {
    statements.push(`
with source_rows as (
  select * from jsonb_to_recordset(${literal(JSON.stringify(rows.slice(offset, offset + 25)))}::jsonb)
    as r(id text, name text, type text, county text, geometry jsonb)
), polygons as (
  select *, extensions.st_setsrid(extensions.st_geomfromgeojson(geometry), 4326) as raw_boundary
  from source_rows
), upserted as (
  insert into public.municipalities(state_code,official_state_id,name,slug,municipality_type,
    county,boundary,data_source_id,source_version)
  select '${state}', p.id, p.name,
    trim(both '-' from regexp_replace(lower(extensions.unaccent(p.name)), '[^a-z0-9]+', '-', 'g'))
      || '-${state.toLowerCase()}-' || p.id,
    p.type, p.county,
    extensions.st_multi(extensions.st_collectionextract(extensions.st_makevalid(p.raw_boundary),3)),
    s.id, s.version
  from polygons p cross join public.data_sources s where s.key = '${key}'
  on conflict(state_code,official_state_id) do update set name=excluded.name,
    municipality_type=excluded.municipality_type, county=excluded.county, boundary=excluded.boundary,
    data_source_id=excluded.data_source_id, source_version=excluded.source_version
  returning id
)
insert into public.coverage(municipality_id,directory_loaded,public_reporting_enabled)
select id,true,true from upserted
on conflict(municipality_id) do update set directory_loaded=true,public_reporting_enabled=true;`);
  }
  statements.push(`
do $$
begin
  if (
    select count(*) from public.municipalities m
    join public.data_sources s on s.id = m.data_source_id
    join public.coverage c on c.municipality_id = m.id
    where s.key = '${key}' and c.directory_loaded and c.public_reporting_enabled
      and not extensions.st_isempty(m.boundary)
  ) <> ${rows.length} then
    raise exception 'Coverage import failed verification for ${key}';
  end if;
end $$;`);
}

statements.push(`
do $$
declare
  sample record;
  matched record;
begin
  for sample in
    select * from (values
      ('NJ', 'Newark', -74.1724, 40.7357),
      ('NC', 'Raleigh', -78.6382, 35.7796),
      ('NC', 'Hyde County', -76.17, 35.50)
    ) as pins(state_code, name, lng, lat)
  loop
    select m.state_code, m.name into matched
    from public.municipalities m
    where extensions.st_covers(m.boundary,
      extensions.st_setsrid(extensions.st_makepoint(sample.lng, sample.lat), 4326))
    order by (m.municipality_type = 'CO'), m.state_code, m.official_state_id
    limit 1;
    if (matched.state_code, matched.name) is distinct from (sample.state_code, sample.name) then
      raise exception 'Unexpected coverage for %, %', sample.name, sample.state_code;
    end if;
    if not exists (
      select 1 from public.search_places(sample.name || ', ' || sample.state_code) p
      join public.municipalities m on m.id = p.id
      where p.name = sample.name and m.state_code = sample.state_code
    ) then
      raise exception 'Directory search failed for %, %', sample.name, sample.state_code;
    end if;
  end loop;
end $$;
commit;`);
if (!dryRun) await writeFile("data/testing-markets-import.sql", statements.join("\n"), "utf8");
