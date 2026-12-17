import {Watch} from "./Watch";
import {useState} from "react";
import {msg} from "./i18n";
import {api} from "./lib";
import {Share} from "./Publications";
import {useRows} from "./useRows";
type Poll={id:string;question:string;total:number;ends_at:string;municipality_id:string;yes:number;no:number;unsure:number};
export const visibleResults=(count:number)=>count>=50;
export function Pulse({item}:{item:string}){
 const data=useRows<Poll>("pulse_results","item_id",item);
 return <>{data?.rows.map(p=><PollForm key={p.id} poll={p}/>)}</>;
}
function PollForm({poll:p}:{poll:Poll}){
 const [answered,setAnswered]=useState(false);
 const [notice,say]=useState("");
 async function submit(action:string,value:string){
 try{await api(action,{town:p.municipality_id,poll:p.id,value});if(action==="pulse-vote")setAnswered(true);say(msg(action==="postal-request"?"Your address is awaiting review.":action==="postal-confirm"?"Address verified.":"Response recorded. Reload for the new count."))}
 catch{say(msg("Check your sign-in, mailing code or prior response."))}
 }
 return <article><h2>{msg("Pulse")} · {p.question}</h2>
 <p>{p.total} {msg("responses")} · {msg("Not a scientific poll")}</p>
 {visibleResults(p.total)?<p>{msg("Yes")} {p.yes} · {msg("No")} {p.no} · {msg("Unsure")} {p.unsure}</p>:<p>{msg("Results appear at 50 responses.")}</p>}
 {!answered&&Date.parse(p.ends_at)>Date.now()&&<>
 <details><summary>{msg("Verify a mailing address")}</summary>
 <p>{msg("Sign in first. An administrator will review your address and mail a code. One response per address.")}</p>
 {["postal-request","postal-confirm"].map(action=><form key={action} onSubmit={e=>{e.preventDefault();void submit(action,String(new FormData(e.currentTarget).get("input")))}}>
 <label>{msg(action==="postal-request"?"Full street address including unit and ZIP":"Mailed code")}<input required name="input"/></label>
 <button>{msg(action==="postal-request"?"Request a code":"Verify code")}</button></form>)}</details>
 <div className="filters">{["Yes","No","Unsure"].map(x=><button key={x} onClick={()=>void submit("pulse-vote",x.toLowerCase())}>{msg(x)}</button>)}</div></>}
 <p role="status">{notice}</p>{answered&&<Watch kind="town" target={p.municipality_id}/>}<Share title={p.question} note={p.total+" "+msg("responses")+" · "+msg("Not a scientific poll")}/></article>;
}