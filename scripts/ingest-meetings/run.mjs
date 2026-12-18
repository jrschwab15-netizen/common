import {fromCover,fromListing,productionTarget,meetingFeed,verified,outcome} from "./verification.mjs";
import {stagingTarget} from "../staging-target.mjs";
import {createClient} from "@supabase/supabase-js";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fetchPage,links} from "../discover-municipal-sources.mjs";
import {parse,nextPages,agendaCenterListings} from "./adapters.mjs";
process.env.TZ="America/New_York";
const root="output/common-private/";
await mkdir(root,{recursive:true});
const production=process.argv.includes("--production");
const url=production?productionTarget(process.env):stagingTarget(process.env.STAGING_SUPABASE_URL);
const db=createClient(url,production?process.env.SUPABASE_SERVICE_ROLE_KEY:process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
async function ok(p){const {data,error}=await p;if(error) throw Error(error.message);return data}
const up=(table,values,onConflict)=>ok(db.from(table).upsert(values,{onConflict}).select().single());
const report={sources:0,verified:0,pages:0,meetings:0,documents:0,failed:[],unchanged:0};
let deadline=Infinity;
async function load(source,url){
 if(Date.now()>deadline)throw Error("Collection time limit");
 const key={source_id:source.id,url};
 const old=await ok(db.from("civic_fetches").select("*").match(key).maybeSingle());
 const headers={};
 if(old?.etag) headers["If-None-Match"]=old.etag;
 if(old?.last_modified) headers["If-Modified-Since"]=old.last_modified;
 const page=await fetchPage(new URL(url),0,headers);
 let id,body;
 if(page.status===304){
   report.unchanged++;
   id=old.data_source_id;
   const prior=await ok(db.from("data_sources").select("*").eq("id",id).single());
   page.checksum=prior.checksum;
   body=Buffer.from(await (await ok(db.storage.from("civic-docs").download(page.checksum))).arrayBuffer());
   if(createHash("sha256").update(body).digest("hex")!==page.checksum)throw Error("Archive mismatch");
   await writeFile(root+page.checksum,body);
   page.text=body.toString();
 }else{
   body=await readFile(root+page.checksum);
   const upload=await db.storage.from("civic-docs").upload(page.checksum,body,{upsert:false,contentType:"application/octet-stream"});
   if(upload.error && !/already exists|duplicate/i.test(upload.error.message))throw upload.error;
   id=(await up("data_sources",{key:"discovery:archive:"+createHash("sha256").update(url+page.checksum).digest("hex"),
    name:"Municipal meeting archive",url,checksum:page.checksum,version:page.retrieved_at,metadata:{retrieved_at:page.retrieved_at}},"key")).id;
 }
 const evidence={...key,etag:page.etag||old?.etag,last_modified:page.last_modified||old?.last_modified,data_source_id:id};
 const finish=()=>up("civic_fetches",{...evidence,last_success:new Date().toISOString()},"source_id,url");
 return {page,body,id,finish};
}
function extract(file){
 return JSON.parse(execFileSync("python",["scripts/ingest-meetings/pdf.py",root+file.page.checksum],{
  env:{PATH:process.env.PATH,LANG:"C.UTF-8",SYSTEMROOT:process.env.SYSTEMROOT},maxBuffer:25000000,timeout:60000
 }));
}
async function ingest(source){
 if(!meetingFeed(source.kind)){
  const file=await load(source,source.url);
  if(!file.body.length)throw Error("Empty response");
  await file.finish();report.pages++;return "archived";
 }
 const queue=[source.url],seen=new Set(),done=[];
 while(queue.length){
   const url=queue.shift();
   if(seen.has(url))continue;
   if(seen.size>=100) throw Error("Pagination limit");
   seen.add(url);
   const {page,id,finish}=await load(source,url);
   report.pages++;
   const rows=parse(page,source.platform,new Date());
   const allowed=kind=>!production||source.kind==="meeting_portal"||source.kind===kind||(kind==="agenda"&&source.kind==="agendas");
   const known=new Set(rows.flatMap(r=>r.docs.map(d=>d.url)));
   const listing=source.platform==="civicplus_agendacenter"&&/catAgendaRow/.test(page.text);
   const extra=listing?[]:links(page).filter(l=>new URL(l.url).origin===new URL(page.url).origin&&/\/ViewFile\/(Agenda|Minutes)\/_\d{8}-\d+/i.test(l.url));
   let missed=0;
   for(const link of extra){
    const kind=/\/ViewFile\/Minutes/i.test(link.url)?"minutes":"agenda";
    if(!allowed(kind)||known.has(link.url)||known.size>=80)continue;
    known.add(link.url);
    try{
     const file=await load(source,link.url);
     if(file.body.subarray(0,5).toString()!=="%PDF-")continue;
     const info=extract(file);
     const record=fromCover(link.url,info);
     if(record){record.docs[0].loaded={file:{id:file.id,page:{checksum:file.page.checksum},finish:file.finish,body:Buffer.from(file.body.subarray(0,5)),bytes:file.body.length},info};rows.push(record)}
     else await file.finish();
    }catch{missed++}
   }
   // Read at most 45 new agendas a run and skip ones already stored, so a large Agenda Center fills in over a few runs.
   let fresh=0;
   if(listing&&allowed("agenda"))for(const item of agendaCenterListings(page,new Date())){
    if(fresh>=45)break;
    if((await ok(db.from("civic_documents").select("id").eq("url",item.agenda).limit(1))).length)continue;
    fresh++;
    try{
     const file=await load(source,item.agenda);
     if(file.body.subarray(0,5).toString()!=="%PDF-"){await file.finish();continue}
     const info=extract(file);
     const record=fromListing(item,info);
     if(record){record.docs[0].loaded={file:{id:file.id,page:{checksum:file.page.checksum},finish:file.finish,body:Buffer.from(file.body.subarray(0,5)),bytes:file.body.length},info};rows.push(record)}
     else await file.finish();
    }catch(e){if(/time limit/i.test(e.message))throw e;missed++}
   }
   for(const link of links(page))if(/^(next|older|next page|previous month)/i.test(link.label)&&new URL(link.url).origin===new URL(source.url).origin)queue.push(link.url);
   for(const next of nextPages(page))if(new URL(next).origin===new URL(source.url).origin)queue.push(next);
   if(!rows.length && !queue.length && seen.size===1){await finish();throw Error("No supported records")}
   for(const {docs,type,...entry} of rows){
     const body=await up("civic_bodies",{municipality_id:source.municipality_id,type,name:type.replaceAll("_"," "),data_source_id:id},"municipality_id,type");
     const meeting=await up("civic_meetings",{...entry,body_id:body.id,source_id:source.id,data_source_id:id},"body_id,scheduled_at");
     report.meetings++;
     for(const doc of docs){
       if(!allowed(doc.kind))continue;
       try{
       const file=doc.loaded?.file??await load(source,doc.url);
       if(file.body.subarray(0,5).toString()!=="%PDF-")throw Error("Unsupported document");
       const sha256=file.page.checksum;
       const match={meeting_id:meeting.id,kind:doc.kind,sha256};
       const old=await ok(db.from("civic_documents").select("id,needs_ocr,text_extracted").match(match).maybeSingle());
       const now=new Date().toISOString();
       const info=old??doc.loaded?.info??extract(file);
       const confirmed=production&&verified({type,...entry},doc.kind,info);
       const proof=confirmed?{verified_source_id:source.id,data_source_id:file.id,url:doc.url}:{};
       if(old)await ok(db.from("civic_documents").update({last_seen_at:now,...proof}).eq("id",old.id));
       else await ok(db.from("civic_documents").insert({...match,...info,data_source_id:file.id,url:doc.url,storage_path:sha256,mime:"application/pdf",bytes:file.bytes??file.body.length,...proof}));
       if(confirmed)report.verified++;
       const field=doc.kind+"_posted_at";
       await ok(db.from("civic_meetings").update({[field]:now}).eq("id",meeting.id).is(field,null));
       await file.finish();report.documents++;
       }catch{missed++}
     }
   }
   if(missed){report.documentErrors=(report.documentErrors??0)+missed;if(!production)process.exitCode=1}
   done.push(finish);
 }
 for(const finish of done.reverse())await finish();
 return "collected";
}
try{
 const started=Date.now();
 const sources=production?await ok(db.from("civic_collection_queue").select("*")
  .order("next_check",{nullsFirst:true}).order("reviewed_at").limit(25)):await ok(db.from("municipal_sources").select("*").eq("review_status","approved").in("kind",["meeting_portal","agendas","minutes"]));
 for(const source of sources){
   if(production&&Date.now()-started>1200000)break;
   source.url=source.url.replace(/^http:/,"https:");
   const before={...report};
   if(production)deadline=Date.now()+240000;
   let result;
   try{result=await ingest(source)}catch(error){
    result=outcome(error);
    report.failed.push({id:source.id,error:result});
    if(!production||result==="retry")process.exitCode=1;
   }
   if(result==="collected"&&report.meetings===before.meetings)result="needs_adapter";
   report.sources++;
   if(production){
    const next=new Date(Date.now()+(result==="retry"?2:24)*3600000);
    await up("civic_source_runs",{source_id:source.id,checked_at:new Date().toISOString(),next_check:next.toISOString(),
     outcome:result,...(result==="collected"?{last_collected:new Date().toISOString()}:{}),meetings:report.meetings-before.meetings,documents:report.documents-before.documents},"source_id");
   }
 }
}finally{await writeFile("output/ingestion.json",JSON.stringify(report,null,2))}
