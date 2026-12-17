import {useEffect,useState} from "react";
import {adminSupabase} from "./admin-auth";
import {msg} from "./i18n";
type Draft={id:string;kind:string;sentences:unknown;civic_meetings:{civic_documents:{id:string;url:string;text_extracted:string[]}[]}};
export default function AdminDrafts(){
 const [rows,set]=useState<Draft[]>([]),[notice,say]=useState(""),[busy,wait]=useState(false);
 async function call(body:Record<string,unknown>){
  wait(true);
  const {data,error}=await adminSupabase.functions.invoke("common-api",{body});
  wait(false);
  if(error){say(msg("Check sources, citations, credentials and town settings."));return}
  if(body.action==="draft-queue")set(data);
  else {say(msg("Saved"));await call({action:"draft-queue"})}
 }
 useEffect(()=>{void call({action:"draft-queue"})},[]);
 return <section className="page"><h1>{msg("Editorial review")}</h1>
 <form onSubmit={e=>{e.preventDefault();void call({action:"draft-create",...Object.fromEntries(new FormData(e.currentTarget))})}}>
 <label>{msg("Meeting ID")}<input name="meeting" required/></label>
 <select name="kind" aria-label={msg("Format")}><option value="recap">{msg("Recap")}</option><option value="explainer">{msg("Explainer")}</option></select>
 <button disabled={busy}>{msg("Request private draft")}</button></form>
 <p role="status">{notice}</p>
 {rows.map(d=><div className="town-panels" key={d.id}>
 <details><summary>{msg("Source pages")}</summary>{d.civic_meetings.civic_documents.map(x=><article key={x.id}>
 <a href={x.url}>{x.id}</a>{x.text_extracted.map((p,i)=><p key={i}>{i+1}. {p}</p>)}</article>)}</details>
 <form onSubmit={e=>{e.preventDefault();try{
 const decision=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value;
 void call({action:"draft-review",id:d.id,decision,sentences:decision==="approved"?JSON.parse(String(new FormData(e.currentTarget).get("text"))):null});
 }catch{say(msg("Check JSON formatting."))}}}>
 <label>{msg("Draft sentences and citations")}<textarea name="text" rows={16} defaultValue={JSON.stringify(d.sentences,null,2)}/></label>
 <label><input type="checkbox" required/>{msg("I checked each claim, quotation and name against the sources.")}</label>
 <button disabled={busy} value="approved">{msg("Approve and publish")}</button>
 <button disabled={busy} formNoValidate value="rejected">{msg("Reject")}</button></form>
 </div>)}</section>
}