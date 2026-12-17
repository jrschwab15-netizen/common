import {useEffect,useState} from "react";
import {adminSupabase as db} from "./admin-auth";
import {msg} from "./i18n";
type Meeting={id:string;scheduled_at:string;civic_bodies:{name:string};civic_live:{active:boolean;articles:{title:string;state:string}[]}|null};
export function AdminMeetings({town}:{town:string}){
 const [meetings,set]=useState<Meeting[]>([]),[metrics,show]=useState<Record<string,number|null>>({});
 const [selected,pick]=useState(""),[notice,say]=useState(""),[revision,reload]=useState(0);
 useEffect(()=>{
 let current=true;
 void db.functions.invoke("common-api",{body:{action:"return-dashboard",town}}).then(({data,error})=>{
 if(!current)return;
 if(error){say(msg("Could not load this town."));return}
 set(data.meetings);show(data.metrics??{});
 });
 return ()=>{current=false}
 },[town,revision]);
 const row=meetings.find(m=>m.id===selected);
 return <section><h2>{msg("Town activity")}</h2>
 <dl>{Object.entries(metrics).filter(([k])=>k!=="municipality_id").map(([k,v])=><div key={k}><dt>{msg(k.replaceAll("_"," "))}</dt><dd>{v==null?msg("No data"):typeof v==="object"?JSON.stringify(v):v}</dd></div>)}</dl>
 <h2>{msg("Vote night")}</h2>
 <label>{msg("Meeting")}<select value={selected} onChange={e=>pick(e.target.value)}><option value="">{msg("Choose a meeting")}</option>
 {meetings.map(m=><option key={m.id} value={m.id}>{m.civic_bodies.name} · {new Date(m.scheduled_at).toLocaleString()}</option>)}</select></label>
 {row&&<form key={row.id} onSubmit={async e=>{
 e.preventDefault();const form=new FormData(e.currentTarget);
 const articles=String(form.get("entries")).split("\n").filter(x=>x.trim()).map(line=>{
 const [state,...words]=line.trim().split(/\s+/);return {state,title:words.join(" ")}
 });
 const {error}=await db.functions.invoke("common-api",{body:{action:"vote-night",meeting:row.id,active:form.has("active"),articles}});
 say(msg(error?"Check each status, title and approved source.":"Meeting coverage saved."));if(!error)reload(x=>x+1);
 }}>
 <label>{msg("One public article per line. Start each with now, next, passed, failed or deferred. Use only the official record.")}
 <textarea name="entries" rows={8} defaultValue={row.civic_live?.articles.map(a=>a.state+" "+a.title).join("\n")}/></label>
 <label><input type="checkbox" name="active" defaultChecked={row.civic_live?.active}/>{msg("Live for up to 18 hours")}</label>
 <button>{msg("Save meeting coverage")}</button></form>}
 <p role="status">{notice}</p></section>
}
