import {useState} from "react";
import {adminSupabase} from "./admin-auth";
import {msg} from "./i18n";
type Request={id:string;address:string;municipalities:{name:string}};
export default function AdminPostal(){
 const [rows,set]=useState<Request[]>([]),[notice,say]=useState("");
 return <section className="page narrow"><h1>{msg("Postal verification")}</h1>
 <button onClick={async()=>{const {data,error}=await adminSupabase.functions.invoke("common-api",{body:{action:"postal-queue"}});if(!error)set(data);else say(msg("Unavailable"))}}>{msg("Load pending requests")}</button>
 <p>{msg("Verify the town, street and unit against postal records. Use the same canonical format for every address. Mail the one-time code to that address only.")}</p>
 {rows.map(r=><form key={r.id} onSubmit={async e=>{e.preventDefault();
 const {data,error}=await adminSupabase.functions.invoke("common-api",{body:{action:"postal-mail",id:r.id,original:r.address,address:new FormData(e.currentTarget).get("address")}});
 if(!error){say(r.address+" · "+data.code);set(rows.filter(x=>x.id!==r.id))}else say(msg("Request unavailable"))}}>
 <h2>{r.municipalities.name}</h2><p>{r.address}</p><label>{msg("Canonical postal address")}<input name="address" required/></label>
 <button>{msg("Issue code for mailing")}</button></form>)}
 <p role="status">{notice}</p><button className="secondary" onClick={()=>say("")}>{msg("Clear code")}</button></section>;
}