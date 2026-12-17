import {Link} from "react-router-dom";
import {useState} from "react";
import {api} from "./lib";
import {msg} from "./i18n";
import {useRows} from "./useRows";
type Follow={target:string;label:string;kind:string};
export function Watch({target,kind,initial=false}:{target:string;kind:string;initial?:boolean}){
 const [on,set]=useState<boolean|undefined>(initial?true:undefined),[error,fail]=useState(false);
 const data=useRows<Follow>("civic_follows","target",target);
 const active=on??!!data?.rows.some(x=>x.kind===kind);
 return <><button className="secondary" aria-pressed={active} onClick={async()=>{
  try{await api("civic-follow",{kind,target,follow:!active});set(!active);fail(false)}catch{fail(true)}
 }}>{msg(active?"Unfollow":"Follow")} {msg(kind)}</button>{error&&<p role="alert"><Link to="/auth">{msg("Sign in to manage follows.")}</Link></p>}</>;
}
export function Watchlist({uid}:{uid:string}){
 const data=useRows<Follow>("civic_follows","member_id",uid);
 return <section><h2>{msg("Your civic follows")}</h2>{data?.rows.map(f=><p key={f.target}>{f.label} <Watch {...f} initial/></p>)}</section>;
}
export function Offers({town,plus,pro}:{town:string;plus:boolean;pro:boolean}){
 const [error,fail]=useState(false);
 async function buy(tier:string){
  try{const {url}=await api<{url:string}>("checkout",{town,tier});if(new URL(url).hostname==="checkout.stripe.com")location.assign(url)}catch{fail(true)}
 }
 async function download(){
  try{
   const {csv}=await api<{csv:string}>("civic-export",{town,tier:"pro"});
   const link=document.createElement("a");link.download="common.csv";link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  }catch{fail(true)}
 }
 if(!plus&&!pro)return null;
 return <aside className="filters">{plus&&<button onClick={()=>void buy("plus")}>{msg("Common Plus · $100 a year")}</button>}
 {pro&&<><button onClick={()=>void buy("pro")}>{msg("Common Pro")}</button><button onClick={()=>void download()}>{msg("Export published items")}</button></>}
 {error&&<p role="alert">{msg("Check your membership and sign-in.")}</p>}</aside>;
}