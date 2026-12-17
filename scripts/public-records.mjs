import {status,lastAction} from "../src/status.ts";
import {createClient} from "@supabase/supabase-js";
export const escapeHtml=(s)=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export async function content(){
 if(process.env.CIVIC_PRERENDER!=="1")return [];
 const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
 if(!key?.startsWith("sb_publishable_"))throw Error("Public reads only");
 const db=createClient(process.env.VITE_SUPABASE_URL,key,{auth:{persistSession:false}});
 async function rows(table,columns){
  const result=[];
  for(let offset=0;;offset+=500){
   const {data,error}=await db.from(table).select(columns+",municipalities!inner(slug)").order("id").range(offset,offset+499);
   if(error)throw error;
   result.push(...data);
   if(data.length<500)return result;
  }
 }
 return [...await rows("civic_threads","id,slug,title,summary,published,civic_items(proposed_on,due_on,external_hold,civic_events(occurred_on,kind,source_url))"),...await rows("civic_items","id,title,summary,published,proposed_on,due_on,external_hold,civic_events(occurred_on,kind,source_url,page,summary)"),...await rows("civic_publications","id,body_name,scheduled_at,minutes_approved_at,sentences,kind")];
}
export function describe(r){
 if(r.published===false||r.review_status)return null;
 const key=r.slug??r.id,kind=r.proposed_on?"items":r.kind==="recap"?"recap":r.kind==="explainer"?"explain":"threads";
 if(!/^[a-z0-9-]+$/i.test(key))throw Error("Invalid record slug");
 const title=r.title??(kind==="recap"?r.body_name+" · "+r.scheduled_at.slice(0,10):r.sentences.find(s=>s.section==="proposal").text);
 const sections=r.summary?[{text:r.summary,refs:[]},...(r.civic_events??[]).map(e=>({text:e.occurred_on+" · "+e.summary,refs:[{url:e.source_url+"#page="+e.page}]}))]:r.sentences;
 const html=sections.map(s=>"<p>"+escapeHtml(s.text)+" "+s.refs.filter(ref=>ref.url.startsWith("https://")).map(ref=>'<a href="'+escapeHtml(ref.url)+'">Source ↗</a>').join(" ")+"</p>").join("");
 const warning=kind==="recap"&&!r.minutes_approved_at?"Unofficial until minutes are approved":"";
 return {card:shareDetails(r,title),path:"/civic/"+kind+"/"+key+"/",title:escapeHtml(title),description:escapeHtml(sections[0].text),html:(warning?"<p>"+warning+"</p>":"")+html,
 json:JSON.stringify({"@context":"https://schema.org","@type":"Article",headline:title,...kind==="recap"?{about:{"@type":"Event",name:r.body_name,startDate:r.scheduled_at}}:{}}).replaceAll("<","\\u003c")};
}
export function shareDetails(r,title,asOf=new Date().toISOString().slice(0,10)){
 const item=r.proposed_on?r:r.civic_items?.[0];
 const events=(item?.civic_events??[]).filter(e=>e.occurred_on<=asOf).sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on));
 const code=item?status(item,asOf):null;
 const labels={boarding:"Boarding",onTrack:"On track",delayed:"Delayed",stalled:"Stalled",landed:"Landed",cancelled:"Cancelled"};
 const link=events[0]?.source_url??r.sentences?.[0]?.refs[0]?.url;
 const source=link?.startsWith("https://")?new URL(link).hostname:"Common · Public record";
 const tag=code?labels[code]:r.kind==="recap"?(r.minutes_approved_at?"Meeting recap":"Unofficial meeting recap"):r.kind?"Voting guide":"Thread";
 const number=code==="stalled"?((Date.parse(asOf)-Date.parse(lastAction(item,asOf)))/86400000)+" days without action"
 :item?events.length+" recorded actions":r.sentences?r.sentences.length+" sourced statements":(r.civic_items??[]).length+" tracked items";
 return {title,status:tag,number,source};
}