import {createClient} from "@supabase/supabase-js";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fetchPage,links} from "../discover-municipal-sources.mjs";
import {parse} from "./adapters.mjs";
process.env.TZ="America/New_York";
const root="output/common-private/";
await mkdir(root,{recursive:true});
const url=process.env.STAGING_SUPABASE_URL;
if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||url.includes("mtllkwmmuqmipavnxqpd")) throw Error("Isolated staging required");
const db=createClient(url,process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
async function ok(p){const {data,error}=await p;if(error) throw Error(error.message);return data}
const up=(table,values,onConflict)=>ok(db.from(table).upsert(values,{onConflict}).select().single());
const report={pages:0,meetings:0,documents:0,failed:[],unchanged:0};
async function load(source,url){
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
 const finish=()=>up("civic_fetches",{...key,etag:page.etag||old?.etag,last_modified:page.last_modified||old?.last_modified,data_source_id:id,last_success:new Date().toISOString()},"source_id,url");
 return {page,body,id,finish};
}
async function ingest(source){
 const queue=[source.url],seen=new Set(),done=[];
 while(queue.length){
   const url=queue.shift();
   if(seen.has(url))continue;
   if(seen.size>=100) throw Error("Pagination limit");
   seen.add(url);
   const {page,id,finish}=await load(source,url);
   report.pages++;
   const rows=parse(page,source.platform,new Date());
   for(const link of links(page))if(/^(next|older|next page|previous month)/i.test(link.label)&&new URL(link.url).origin===new URL(source.url).origin)queue.push(link.url);
   if(!rows.length && !queue.length && seen.size===1) throw Error("No supported records");
   for(const {docs,type,...entry} of rows){
     const body=await up("civic_bodies",{municipality_id:source.municipality_id,type,name:type.replaceAll("_"," "),data_source_id:id},"municipality_id,type");
     const meeting=await up("civic_meetings",{...entry,body_id:body.id,source_id:source.id,data_source_id:id},"body_id,scheduled_at");
     report.meetings++;
     for(const doc of docs){
       const file=await load(source,doc.url);
       if(file.body.subarray(0,5).toString()!=="%PDF-")throw Error("Unsupported document");
       const sha256=file.page.checksum;
       const match={meeting_id:meeting.id,kind:doc.kind,sha256};
       const old=await ok(db.from("civic_documents").select("id").match(match).maybeSingle());
       const now=new Date().toISOString();
       if(old)await ok(db.from("civic_documents").update({last_seen_at:now}).eq("id",old.id));
       else{
         const info=JSON.parse(execFileSync("python",["scripts/ingest-meetings/pdf.py",root+sha256],{maxBuffer:25000000,timeout:60000}));
         await ok(db.from("civic_documents").insert({...match,...info,data_source_id:file.id,url:doc.url,storage_path:sha256,mime:"application/pdf",bytes:file.body.length}));
       }
       const field=doc.kind+"_posted_at";
       await ok(db.from("civic_meetings").update({[field]:now}).eq("id",meeting.id).is(field,null));
       await file.finish();report.documents++;
     }
   }
   done.push(finish);
 }
 for(const finish of done.reverse())await finish();
}
try{
 const sources=await ok(db.from("municipal_sources").select("*").eq("review_status","approved").in("kind",["meeting_portal","agendas","minutes"]));
 for(const source of sources){
   try{await ingest(source)}catch(error){report.failed.push({id:source.id,error:error.name});process.exitCode=1}
 }
}finally{await writeFile("output/ingestion.json",JSON.stringify(report,null,2))}
