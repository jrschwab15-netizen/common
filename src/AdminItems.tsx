import {useEffect,useState} from "react";
import {adminSupabase as db} from "./admin-auth";
import {msg} from "./i18n";
const operations=["create","referred","studied","scheduled","adopted","funded","in_progress","completed","rejected","withdrawn","hold","resume","merge","verify","correction"];
export default function AdminItems(){
 const [docs,set]=useState<{id:string;meeting_id:string;url:string;text_extracted:string[]}[]>([]);
 const [notice,say]=useState("");
 const [doc,pick]=useState("");
 const [op,choose]=useState("create");
 useEffect(()=>{void db.functions.invoke("common-api",{body:{action:"civic-library"}}).then(({data,error})=>error?say(msg("Could not open the archive.")):set(data))},[]);
 return <section className="page narrow"><h1>{msg("Civic records")}</h1>
 <form onSubmit={async e=>{
 e.preventDefault();const payload=Object.fromEntries([...new FormData(e.currentTarget)].filter(([,v])=>v));
 const {data,error}=await db.functions.invoke("common-api",{body:{action:"civic-edit",payload}});
 say(error?msg("Review the IDs, page and date. Nothing saved."):msg("Saved")+" "+data.id);
 }}>
 <label>{msg("Source document")}<select required name="document" value={doc} onChange={e=>pick(e.target.value)}><option value="">{msg("Choose a record")}</option>
 {docs.map(d=><option key={d.id} value={d.id}>{d.meeting_id} · {d.url}</option>)}</select></label>
 <details><summary>{msg("Read extracted pages")}</summary>{docs.find(d=>d.id===doc)?.text_extracted?.map((p,i)=><p key={i}>{i+1}. {p}</p>)}</details>
 <label>{msg("Action")}<select name="operation" value={op} onChange={e=>choose(e.target.value)}>{operations.map(o=><option key={o} value={o}>{msg(o.replaceAll("_"," "))}</option>)}</select></label>
 <label>{msg("Page")}<input name="page" type="number" min={1} required/></label>
 {op==="create"&&<><label>{msg("Existing thread ID, or leave blank")}<input name="thread"/></label>
 <label>{msg("Due date, if sourced")}<input type="date" name="due"/></label>
 <label>{msg("Significance from 1 to 3")}<input name="significance" type="number" min={1} max={3} defaultValue="1"/></label></>}
 {["create","verify"].includes(op)&&<label>{msg("Title or verified public name")}<input required name="title"/></label>}
 {op==="verify"&&<><label>{msg("Account ID")}<input name="account" required/></label><select aria-label={msg("Role")} name="role"><option value="board">{msg("Board")}</option><option value="elected">{msg("Elected official")}</option></select></>}
 {!["create","verify","correction"].includes(op)&&<label>{msg("Item ID")}<input required name="item"/></label>}
 {op==="merge"&&<label>{msg("Keep this item ID")}<input required name="target"/></label>}
 {!["verify","correction","merge"].includes(op)&&<label>{msg("Action date")}<input type="date" name="date" required/></label>}
 <label>{msg("Public summary or review reason")}<textarea required name="summary"/></label>
 <button>{msg("Confirm and publish")}</button><p role="status">{notice}</p>
 </form></section>;
}