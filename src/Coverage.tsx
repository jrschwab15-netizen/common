import {useEffect,useState} from "react";
import {supabase} from "./lib";
import {t} from "./i18n";
type Row={name:string;municipality_id:string;approved_sources:number;bodies:number;meetings:number;agenda_share:number|null;minutes_share:number|null;median_days:number|null;latest_fiscal_year:number|null;last_success:string|null};
export default function Coverage({town}:{town?:string}){
 const [rows,set]=useState<Row[]>([]);
 useEffect(()=>{
   const abort=new AbortController();
   const q=supabase.from("civic_coverage").select("*").order("name");
   void (town?q.eq("municipality_id",town):q).abortSignal(abort.signal).then(({data})=>{if(!abort.signal.aborted)set(data??[])});
   return ()=>abort.abort();
 },[town]);
 const pct=(v:number|null)=>v==null?"…":Math.round(v*100)+"%";
 if(town)return <p className="muted">{t("coverage")} · {rows[0]?.last_success?rows[0].meetings+" "+t("meetings")+" · "+pct(rows[0].minutes_share)+" "+t("minutes"):t("noArchive")}</p>;
 return <section className="page"><h1>{t("coverage")}</h1><div style={{overflowX:"auto"}}><table>
 <thead><tr>{(["town","sources","bodies","meetings","agendas","minutes","delay","year","lastRun"] as const).map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={r.municipality_id}><th>{r.name}</th><td>{r.approved_sources}</td><td>{r.bodies}</td><td>{r.meetings}</td><td>{pct(r.agenda_share)}</td><td>{pct(r.minutes_share)}</td><td>{r.median_days?.toFixed(1)}</td><td>{r.latest_fiscal_year}</td><td>{r.last_success}</td></tr>)}</tbody></table></div></section>;
}
