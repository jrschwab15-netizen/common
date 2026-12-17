import {useEffect,useState} from "react";
import {supabase} from "./lib";
import {t} from "./i18n";
type Stat={metric:Parameters<typeof t>[0];amount:number|null;rating:string|null;url:string;fiscal_year:number;peer_median:number|null};
export const dollars=(n:number|null)=>n===null?"…":n.toLocaleString("en-US",{style:"currency",currency:"USD",minimumFractionDigits:0,maximumFractionDigits:2});
export default function Numbers({id,compact=false}:{id:string;compact?:boolean}){
 const [rows,set]=useState<Stat[]>([]);
 useEffect(()=>{const a=new AbortController();
 void supabase.from("town_numbers").select("*").eq("municipality_id",id).order("fiscal_year",{ascending:false}).abortSignal(a.signal)
 .then(({data})=>{if(!a.signal.aborted)set(data??[])});return ()=>a.abort()},[id]);
 const shown=compact?rows.filter((r,i)=>["single_family_bill","residential","bond_rating","operating_budget"].includes(r.metric)&&rows.findIndex(x=>x.metric===r.metric)===i):rows;
 return <section><h2>{t("fiscal")}</h2>{!shown.length&&<p>{t("noFiscal")}</p>}
 <div className="town-panels">{shown.map(r=><section key={r.metric+r.fiscal_year}>
 <h3>{t(r.metric)}</h3><strong>{r.rating??dollars(r.amount)}</strong>
 <p>{t("median")} · {dollars(r.peer_median)}</p><a href={r.url}>DLS · FY {r.fiscal_year} ↗</a>
 </section>)}</div></section>;
}