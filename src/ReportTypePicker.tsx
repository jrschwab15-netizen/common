import {useState} from "react";
import {reportType,taxonomy} from "../supabase/functions/_shared/report-taxonomy";
import { useScreenTransition } from "./useScreenTransition";

export function ReportIcon({id}: {id: string}) {
  return <img className="report-type-icon" src={reportIconUrl(id)} alt="" />;
}
export function reportIconUrl(id:string) {
  const icon=taxonomy.find(group=>group.id===id)??reportType(id);
  return import.meta.env.BASE_URL+"report-icons/"+icon.id+".svg";
}

export default function ReportTypePicker({value,onChange}: {value:string;onChange:(value:string)=>void}) {
  const [group,setGroup]=useState<string|null>();
  const [query,setQuery]=useState("");
  const tiles = useScreenTransition<HTMLDivElement>(group ?? "categories", group !== undefined);
  const selected=reportType(value);
  const search=query.trim().toLowerCase();
  const current=taxonomy.find(candidate=>candidate.id===group);
  const choices=search ? taxonomy.flatMap(parent=>parent.types.filter(type=>
    (parent.label+" "+type.label).toLowerCase().includes(search))) : current?.types;
  return <fieldset className="report-category-field">
    <legend>What did you spot?</legend>
    <label>Search issue types <input type="search" value={query} onChange={event=>setQuery(event.target.value)} /></label>
    {current&&<button className="secondary" type="button" onClick={()=>{setGroup(null);setQuery("");}}>Back to categories</button>}
    <p aria-live="polite">{value ? "Selected: "+selected.label : "Choose an issue type."}</p>
    <div ref={tiles} className="report-type-grid">
      {choices ? choices.map(type=><button key={type.id} type="button" aria-pressed={selected.id===type.id && !!value} onClick={()=>onChange(type.id)}>
        <ReportIcon id={type.id}/><span>{type.label}</span>
      </button>) : taxonomy.map(parent=><button key={parent.id} type="button" onClick={()=>setGroup(parent.id)}>
        <ReportIcon id={parent.id} />
        <span>{parent.label}</span>
      </button>)}
    </div>
    {choices?.length===0&&<p>No issue types match your search.</p>}
  </fieldset>;
}
