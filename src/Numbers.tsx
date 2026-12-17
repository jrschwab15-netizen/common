import {useRows} from "./useRows";
import {useEffect,useState} from "react";
import {supabase} from "./lib";
import {t} from "./i18n";
type Stat={metric:Parameters<typeof t>[0];amount:number|null;rating:string|null;url:string;fiscal_year:number;peer_median:number|null};
export const dollars=(n:number|null)=>n===null?"…":n.toLocaleString("en-US",{style:"currency",currency:"USD",minimumFractionDigits:0,maximumFractionDigits:2});
export function latestFigures(rows:Stat[]){
 return rows.filter(r=>["single_family_bill","residential","bond_rating","operating_budget"].includes(r.metric))
 .sort((a,b)=>b.fiscal_year-a.fiscal_year).filter((r,i,a)=>a.findIndex(x=>x.metric===r.metric)===i);
}
export default function Numbers({id,compact=false}:{id:string;compact?:boolean}){
 const [rows,set]=useState<Stat[]>([]);
 useEffect(()=>{const a=new AbortController();
 void supabase.from("town_numbers").select("*").eq("municipality_id",id).order("fiscal_year",{ascending:false}).abortSignal(a.signal)
 .then(({data})=>{if(!a.signal.aborted)set(data??[])});return ()=>a.abort()},[id]);
 const shown=compact?latestFigures(rows):rows;
 const finance=useRows<{fiscal_year:number;spending_dollars:number;total_operating_dollars:number|null;scope:string;source:{url:string}}>("municipal_public_works_finance","municipality_id",id,"fiscal_year,spending_dollars,total_operating_dollars,scope,source:data_sources(url)");
 const actual=finance?.rows.filter(r=>r.scope==="MA DLS Schedule A · General Fund Public Works"&&r.source?.url).sort((a,b)=>b.fiscal_year-a.fiscal_year)[0];
 if(!shown.length&&compact)return null;
 return <section><h2>{t("fiscal")}</h2>{!shown.length&&!actual&&<p>{t("noFiscal")}</p>}
 <div className="town-panels figures">{actual&&!compact&&!shown.some(x=>x.metric==="public_works")&&<section><h3>{t("public_works")}</h3><strong>{dollars(actual.spending_dollars)}</strong><a href={actual.source.url}>DLS Schedule A · FY {actual.fiscal_year} ↗</a></section>}{shown.map(r=><section key={r.metric+r.fiscal_year}>
 <h3>{t(r.metric)}</h3><strong>{r.rating??dollars(r.amount)}</strong>
 {r.peer_median!=null&&<p>{t("median")} · {dollars(r.peer_median)}</p>}<a href={r.url}>DLS · FY {r.fiscal_year} ↗</a>
 </section>)}</div></section>;
}