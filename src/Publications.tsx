import {supabase} from "./lib";
import {Watch} from "./Watch";
import {useEffect,useState} from "react";
import {Link,useParams} from "react-router-dom";
import {useRows} from "./useRows";
import {msg} from "./i18n";
type Publication={id:string;municipality_id:string;kind:string;body_name:string;minutes_approved_at:string|null;scheduled_at:string;sentences:{section:string;text:string;refs:{url:string;page:number}[]}[]};
const date=(row:Publication)=>new Date(row.scheduled_at).toLocaleDateString("en-US",{timeZone:"America/New_York",month:"long",day:"numeric",year:"numeric"});
export function Share({title,note,path,town}:{title:string;note:string;path?:string;town?:string}){
 const [message,set]=useState("");
 const route=path||location.hash.slice(1);
 const indexed=import.meta.env.VITE_STATIC_RECORDS&&/^\/civic\/(items|threads|recap|explain)\/[a-z0-9-]+$/i.test(route);
 const link=location.origin+(indexed?route+"/":"/#"+route);
 function track(){
 if(town)void supabase.auth.getSession().then(({data})=>{if(data.session)void supabase.rpc("civic_touch",{kind:"share",town}).then(()=>{})});
 }
 function card(){
  const canvas=document.createElement("canvas");
  canvas.width=1200;canvas.height=630;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle="#152440";ctx.fillRect(0,0,1200,630);
  ctx.fillStyle="#b9ccff";ctx.font="bold 40px Arial";ctx.fillText("common.",68,94);
  ctx.fillStyle="white";ctx.font="bold 60px Arial";
  let line="",y=202;
  for(const word of title.split(" ")){
   if(ctx.measureText(line+word).width>1050){ctx.fillText(line,68,y,1050);y+=73;line=""}
   if(y>360)break;
   line+=word+" ";
  }
  if(y<=360)ctx.fillText(line,68,y,1050);
  ctx.font="34px Arial";ctx.fillText(note,68,474,1050);ctx.fillStyle="#b9ccff";ctx.fillText(link,68,555,1050);
  const a=document.createElement("a");a.href=canvas.toDataURL();a.download="common.png";a.click();track();
 }
 return <div className="filters">{indexed&&<a download href={link+"square.png"}>{msg("Square image")}</a>}<button onClick={card}>{msg("Save share card")}</button>
 <button className="secondary" onClick={()=>navigator.clipboard.writeText(link).then(()=>{track();set(msg("Copied"))},()=>set(link))}>{msg("Copy link")}</button><span role="status">{message}</span></div>;
}
export function Latest({town,recaps}:{town:string;recaps:boolean}){
 const data=useRows<Publication>("civic_publications","municipality_id",town);
 const rows=data?.rows.slice().sort((a,b)=>b.scheduled_at.localeCompare(a.scheduled_at))??[];
 const recap=recaps&&rows.find(r=>r.kind==="recap");
 return <>{recap?<><Link to={"/civic/recap/"+recap.id}>{recap.body_name} · {date(recap)}</Link>
 {!recap.minutes_approved_at&&<p>{msg("Unofficial until minutes are approved")}</p>}<p>{recap.sentences[0].text}</p></>:<p>{msg(recaps?"No meeting recap has been published yet.":"Meeting recaps are not available here yet.")}</p>}
 {rows.filter(r=>r.kind==="explainer").map(r=><Link key={r.id} to={"/civic/explain/"+r.id}>{r.sentences[0].text} →</Link>)}</>;
}
const sections:Record<string,string>={summary:"In 60 seconds",decision:"Decided",next:"Coming up",proposal:"What it does",passes:"If it passes",fails:"If it fails",proposer:"Who proposed it",cost:"Total cost",perHome:"Cost per home",for:"For",against:"Against"};
export default function PublicationPage(){
 const {id}=useParams();
 const data=useRows<Publication>("civic_publications","id",id!);
 const p=data?.rows[0];
 useEffect(()=>{if(p?.kind==="recap"&&p.municipality_id)void supabase.auth.getSession().then(({data})=>{if(data.session)void supabase.rpc("civic_touch",{town:p.municipality_id,kind:"recap",topic_name:p.id}).then(()=>{})})},[p]);
 if(!p)return <p className="page">{msg(data?"No published record available.":"Loading…")}</p>;
 const recap=p.kind==="recap",title=recap?p.body_name:p.sentences.find(s=>s.section==="proposal")?.text??p.body_name;
 const warning=recap&&!p.minutes_approved_at?msg("Unofficial until minutes are approved"):"";
 function section(key:string){
  const lines=p!.sentences.filter(s=>s.section===key);
  if(!lines.length&&!["for","against"].includes(key))return null;
  return <article key={key} className={"topic "+key}><h2>{msg(sections[key])}</h2>
   {lines.map((line,i)=><p key={i}>{line.text} {line.refs.map((r,j)=><a key={j} href={r.url}>{msg("Source")} {j+1} ↗ </a>)}</p>)}
   {!lines.length&&<p>{msg(key==="for"?"No public statement for this was found.":"No public statement against this was found.")}</p>}</article>;
 }
 return <section className="page narrow civic-record">
 <p className="eyebrow">{msg(recap?"Meeting recap":"Voting guide")} · {date(p)}</p><h1>{title}</h1>
 {warning&&<p className="notice">{warning}</p>}
 {recap?["summary","decision","next"].map(section):<>
 <div className="paired">{section("passes")}{section("fails")}</div>
 {["proposal","cost","perHome","proposer"].map(section)}
 <div className="paired">{section("for")}{section("against")}</div></>}
 {recap&&p.municipality_id&&<Watch kind="town" target={p.municipality_id}/>}<Share town={p.municipality_id} title={title} note={warning||date(p)}/><Link to="/corrections">{msg("Corrections")}</Link></section>;
}