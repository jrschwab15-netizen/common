import {readFileSync,writeFileSync} from "node:fs";
import {slugify,validate} from "./import-massgis.mjs";

const {features}=JSON.parse(readFileSync("data/municipalities.geojson","utf8"));
validate(features);
const towns=features.map(({properties: {TOWN,TOWN_ID}})=>({
  name:TOWN.trim().toLowerCase().replace(/\b\p{L}/gu,letter=>letter.toUpperCase()),slug:slugify(TOWN,TOWN_ID),
})).sort((a,b)=>a.slug.localeCompare(b.slug));
writeFileSync("data/municipality-pages.json",JSON.stringify(towns,null,2)+"\n");
