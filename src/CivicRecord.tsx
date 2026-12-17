import {useRows} from "./useRows";
import {Watch} from "./Watch";
import {Pulse} from "./Pulse";
import {Share} from "./Publications";
import {useState} from "react";
import {Link,useParams} from "react-router-dom";
import {api} from "./lib";
import {msg} from "./i18n";
import {status,version,type ItemState} from "./status";
export const rules={
 boarding:["Boarding","Raised, with no further action yet."],onTrack:["On track","Action recorded within 180 days and no missed due date."],
 delayed:["Delayed","The due date passed or an external hold was recorded."],stalled:["Stalled","No recorded action in 180 days."],
 landed:["Landed","A source records completion."],cancelled:["Cancelled","A source records rejection or withdrawal."]
};
type Event={summary:string;occurred_on:string;kind:string;source_url:string;page:number};
type Item=ItemState & {thread_id:string;body_id:string;id:string;title:string;summary:string;municipality_id:string;civic_events:Event[];civic_responses:{id:string;name:string;body:string}[]};
export function Chip({item}:{item:ItemState}){
 const code=status(item),[label,why]=rules[code];
 return <details className={"chip "+code}><summary>{msg(label)}</summary><p>{msg(why)} · {version}</p></details>;
}
export function Threads({town,compact=false}:{town:string;compact?:boolean}){
 const data=useRows<{slug:string;title:string;summary:string;civic_items?:ItemState[]}>("civic_threads","municipality_id",town,"slug,title,summary,civic_items(proposed_on,due_on,external_hold,civic_events(occurred_on,kind))");
 return <>{data?.rows.slice(0,compact?3:undefined).map(x=><article key={x.slug}>{x.civic_items?.length===1&&<Chip item={x.civic_items[0]}/>}<Link to={"/civic/threads/"+x.slug}>{x.title} →</Link><p>{x.summary}</p></article>)}
 {!compact&&data&&!data.rows.length&&<p>{msg(data.error?"Could not load threads.":"No public threads yet.")}</p>}</>;
}
export function Corrections(){
 const data=useRows<{id:string;description:string;created_at:string;source_url:string}>("civic_corrections","","");
 return <section className="page narrow"><h1>{msg("Corrections")}</h1>
 {data?.rows.map(r=><article key={r.id}><a href={r.source_url}>{r.created_at.slice(0,10)}</a><p>{r.description}</p></article>)}
 {data&&!data.rows.length&&<p>{msg(data.error?"Could not load corrections.":"No corrections published yet.")}</p>}</section>;
}
export default function CivicRecord(){
 const {slug,id}=useParams();
 const [notice,say]=useState("");
 const data=useRows<Item>("civic_items",id?"id":"civic_threads.slug",id||slug!,"*,civic_threads!inner(slug),civic_events(*),civic_responses(*)");
 return <section className="page narrow civic-record">
 {data&&!data.rows.length&&<p>{msg("No published record available.")}</p>}
 {data?.rows.map(item=><article key={item.id}>
 <Chip item={item}/><h1>{item.title}</h1><p>{item.summary}</p>
 {!id&&<Link to={"/civic/items/"+item.id}>{msg("View item")} →</Link>}
 <div className="filters"><Watch kind="item" target={item.id}/>{item.thread_id&&<Watch kind="thread" target={item.thread_id}/>}{item.body_id&&<Watch kind="board" target={item.body_id}/>}</div>
 <Share town={item.municipality_id} title={item.title} note={msg(rules[status(item)][0])}/>
 <h2>{msg("Public actions")}</h2>
 {[...item.civic_events as Event[]].sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on)).map((e,i)=><article key={i}><time>{e.occurred_on}</time><p>{e.summary}</p><a href={e.source_url+"#page="+e.page}>{msg("Source page")} {e.page} ↗</a></article>)}
 {item.civic_responses.map(r=><blockquote key={r.id}><strong>{msg("Official response")} · {r.name}</strong><p style={{whiteSpace:"pre-wrap"}}>{r.body}</p></blockquote>)}
 <Pulse item={item.id}/>
 {id&&<details><summary>{msg("Reply as a verified board or elected official")}</summary><form onSubmit={async e=>{
 e.preventDefault();const body=new FormData(e.currentTarget).get("reply");
 try{await api("civic-response",{payload:{body,item:id}});say(msg("Response published. Reload to view it."))}catch{say(msg("A verified account for this town is required."))}
 }}><label>{msg("Response, published as written")}<textarea required name="reply" maxLength={5000}/></label><button>{msg("Publish response")}</button><p role="status">{notice}</p></form></details>}
 </article>)}
 <Link to="/corrections">{msg("Corrections")}</Link></section>;
}