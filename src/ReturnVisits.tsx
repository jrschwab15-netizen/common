import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {msg} from "./i18n";
import {supabase} from "./lib";
import {useRows} from "./useRows";
import {lastAction,status,type ItemState} from "./status";
import {Share} from "./Publications";
import {Watch} from "./Watch";

type Entry={title:string;state:"next"|"now"|"passed"|"failed"|"deferred"};
type Live={id:string;name:string;updated_at:string;minutes_approved_at:string|null;url:string;articles:Entry[]};
export function Visit({town}:{town:string}){
 const [count,set]=useState(0);
 useEffect(()=>{
  let mounted=true;
  const timer=setTimeout(async()=>{
   const {data}=await supabase.auth.getSession();
   if(!mounted||!data.session)return;
   const result=await supabase.rpc("civic_touch",{town,kind:"visit"});
   if(mounted)set(result.data??0);
  },100);
  return ()=>{mounted=false;clearTimeout(timer)};
 },[town]);
 return count>0?<p role="status">{count} {msg(count===1?"update since your last visit":"updates since your last visit")}</p>:null;
}
export function LiveVotes({town}:{town:string}){
 const [rows,set]=useState<Live[]>([]);
 useEffect(()=>{
  const controller=new AbortController();
  async function poll(){
   const {data}=await supabase.from("vote_night").select("*").eq("municipality_id",town).abortSignal(controller.signal);
   if(!controller.signal.aborted)set(data??[]);
  }
  void poll();const timer=setInterval(()=>{if(!document.hidden)void poll()},30000);
  return ()=>{controller.abort();clearInterval(timer)};
 },[town]);
 return <div aria-live="polite">{rows.map(row=>{
 const decided=row.articles.filter(a=>["passed","failed","deferred"].includes(a.state));
 return <section className="night" key={row.id}>
 <b>{msg("LIVE")} · {msg("Updated")} {new Date(row.updated_at).toLocaleTimeString()}</b>
 <h2>{row.name}</h2>{!row.minutes_approved_at&&<p>{msg("Unofficial until minutes are approved")}</p>}
 <strong>{decided.length} {msg("of")} {row.articles.length} {msg("decided")}</strong>
 {["now","next","passed","failed","deferred"].map(state=>{
 const list=row.articles.filter(a=>a.state===state);
 return list.length?<div key={state}><h3>{msg(state==="now"?"Happening now":state==="next"?"Still to come":state)}</h3>
 {list.map((a,i)=><p key={i}>{a.title}</p>)}</div>:null
 })}
 <a href={row.url}>{msg("Meeting source")} ↗</a><Share title={row.name} note={decided.length+" "+msg("decided · Unofficial")} town={town}/>
 </section>})}</div>
}
type Quiet=ItemState&{id:string;title:string;body_id:string;board_name?:string};
export function Stalled({town,name}:{town:string;name:string}){
 const [board,pick]=useState("");
 const data=useRows<Quiet>("stalled_candidates","municipality_id",town);
 const today=new Date().toISOString().slice(0,10);
 const rows=data?.rows.filter(r=>status(r,today)==="stalled").sort((a,b)=>lastAction(a,today).localeCompare(lastAction(b,today)))??[];
 return <div className="civic-record"><h1>{msg("Stalled in")} {name}</h1>
 <p>{msg("No recorded action for 180 days or more. Longest first.")}</p>
 <label>{msg("Board")}<select value={board} onChange={e=>pick(e.target.value)}><option value="">{msg("All boards")}</option>
 {[...new Map(rows.filter(r=>r.body_id).map(r=>[r.body_id,r.board_name])).entries()].map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
 {data?.error?<p>{msg("Could not load items.")}</p>:data&&!rows.length&&<p>{msg("No published stalled items.")}</p>}
 {rows.filter(r=>!board||r.body_id===board).map(r=>{
 const days=(Date.parse(today)-Date.parse(lastAction(r,today)))/86400000;
 return <article key={r.id}><b>{days} {msg("days without a recorded action")}</b><h2>{r.title}</h2><p>{r.board_name}</p>
 <Link to={"/civic/items/"+r.id}>{msg("See the history")}</Link> · <Link to="/contact">{msg("Ask the board")}</Link>
 <Share town={town} title={r.title} note={days+" "+msg("days stalled")} path={"/civic/items/"+r.id}/></article>
 })}</div>
}
export function Year({town,name}:{town:string;name:string}){
 const data=useRows<{year:number;meetings:number;minutes:number;boards:number}>("civic_year","municipality_id",town);
 const follows=useRows<{label:string}>("civic_follows","municipality_id",town);
 return <div className="civic-record"><h1>{name} · {msg("Year in review")}</h1>
 {data?.rows.slice().sort((a,b)=>b.year-a.year).map(r=><article key={r.year}><h2>{r.year}</h2>
 <p>{r.meetings} {msg("public meetings")} · {r.boards} {msg("boards")} · {r.minutes} {msg("with minutes")}</p></article>)}
 {data&&!data.rows.length&&<p>{msg("No published year yet.")}</p>}
 {!!follows?.rows.length&&<aside>{msg("Private · Your current follows")} · {follows.rows.length}</aside>}
 <Watch target={town} kind="town"/></div>
}
export function Frequency({uid}:{uid:string}){
 const [value,set]=useState(""),[error,fail]=useState(false);
 useEffect(()=>{void supabase.from("member_community_preferences").select("civic_frequency").eq("user_id",uid).maybeSingle().then(({data})=>set(data?.civic_frequency??"daily"))},[uid]);
 return <label>{msg("Email schedule")}<select disabled={!value} value={value} onChange={async e=>{
 const frequency=e.currentTarget.value;
 const result=await supabase.rpc("set_digest",{frequency});fail(!!result.error);if(!result.error)set(frequency)
 }}><option value="daily">{msg("At most once a day")}</option><option value="sunday">{msg("Sunday summary")}</option></select>
 {error&&msg("Could not save schedule.")}</label>
}
