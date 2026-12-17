import type {Place} from "./lib";
import towns from "../data/municipality-pages.json";
import pilot from "../docs/redesign/inside-95-towns.csv?raw";
const names=pilot.trim().split(/\r?\n/).slice(1).map(line=>line.split(",")[0]);
export const cohort=towns.filter(t=>names.includes(t.name));
export const beta=cohort.filter(t=>["Lexington","Stoneham","Arlington","Waltham"].includes(t.name));
export function rankTowns(rows:Place[],query:string){
 const q=query.trim().toLowerCase().replace(/,?\s+(ma|nj|nc|massachusetts|new jersey|north carolina)$/,"");
 const score=(p:Place)=>p.name.toLowerCase()===q?0:p.name.toLowerCase().startsWith(q)?1:p.matched_alias?2:3;
 const sorted=rows.filter(p=>score(p)<2||!p.matched_alias||p.matched_alias.toLowerCase().startsWith(q))
 .sort((a,b)=>score(a)-score(b)||Number(b.slug.includes("-ma-"))-Number(a.slug.includes("-ma-"))||a.name.localeCompare(b.name));
 return sorted.filter((p,i)=>sorted.findIndex(other=>other.id===p.id)===i)
 .map(p=>score(p)<2?{...p,matched_alias:undefined}:p);
}
