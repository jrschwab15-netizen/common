const groups = [
  ["trash_cleanliness", "Trash & cleanliness", "#d0e7ac", "Litter|Overflowing public bin|Illegal dumping|Broken glass|Missed public trash collection|Animal waste|Illegal posters"],
  ["roads_streets", "Roads & streets", "#f8c19b", "Pothole|Damaged pavement|Sinkhole|Road debris|Damaged curb|Faded road markings|Damaged guardrail"],
  ["sidewalks_accessibility", "Sidewalks & accessibility", "#e6cca9", "Cracked sidewalk|Obstruction|Damaged ramp|Inaccessible crossing|Uneven pavement|Missing accessibility feature"],
  ["parks_recreation", "Parks & recreation", "#c4e3a4", "Damaged playground|Broken bench|Neglected field|Damaged court|Broken fence|Damaged trail|Broken drinking fountain|Public restroom issue"],
  ["traffic_infrastructure", "Traffic infrastructure", "#f5c68e", "Broken traffic signal|Missing sign|Damaged sign|Faded crosswalk|Damaged pedestrian signal|Obstructed sightline"],
  ["lighting_utilities", "Lighting & utilities", "#f4d881", "Broken streetlight|Damaged pole|Exposed utility equipment|Damaged utility cover|Public lighting outage"],
  ["snow_ice", "Snow & ice", "#b9ddf2", "Unplowed road|Untreated public sidewalk|Blocked crossing|Ice buildup|Plow damage|Obstructed hydrant"],
  ["trees_vegetation", "Trees & vegetation", "#a9d9a9", "Fallen tree|Fallen branch|Overgrowth|Damaged public tree|Invasive vegetation|Obstructed pathway"],
  ["water_drainage", "Water & drainage", "#9fdbed", "Blocked storm drain|Standing water|Flooding|Damaged catch basin|Suspected public water leak|Drainage erosion"],
  ["graffiti_vandalism", "Graffiti & vandalism", "#dbc4ef", "Graffiti|Defaced sign|Vandalized structure|Damaged public artwork|Vandalized public property"],
  ["transit_cycling", "Transit & cycling", "#a9c3f6", "Damaged bus shelter|Blocked bike lane|Damaged bike rack|Damaged transit signage|Deteriorated bike path|Damaged public parking equipment"],
  ["public_facilities_environment", "Public facilities & environment", "#f0b9b2", "Damaged public building|Public cemetery maintenance|Abandoned object|Dead animal|Damaged public infrastructure|Suspected pollution|Damaged public stairs|Other public issue"],
] as const;

export const taxonomy = groups.map(([id,label,color,entries]) => ({
  id,label,color,types:entries.split("|").map(label => ({id:label.toLowerCase().replaceAll(" ","_"),label})),
}));

export const legacyTypes: Record<string,string> = {
  "Litter / public bins": "litter",
  "Illegal dumping": "illegal_dumping",
  "Pothole / road damage": "pothole",
  "Sidewalk obstruction": "obstruction",
  "Public graffiti": "graffiti",
  "Park / trail maintenance": "damaged_trail",
  "Signs / drains / lighting": "damaged_sign",
  "Roadkill": "dead_animal",
  "Stinging insects / nests": "other_public_issue",
  "Other non-emergency safety hazard": "other_public_issue",
  "Other public infrastructure": "damaged_public_infrastructure",
};

export const reportTypes = taxonomy.flatMap(group => group.types.map(type=>({...type,group:group.id,color:group.color})));
export const reportTypeIds = new Set(reportTypes.map(type=>type.id));
export function reportType(value:string) {
  return reportTypes.find(type=>type.id===(Object.hasOwn(legacyTypes,value)?legacyTypes[value]:value))
    ?? reportTypes.find(type=>type.id==="other_public_issue")!;
}
