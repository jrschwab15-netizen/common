// Reviewed evidence must be a checksummed data_sources record in staging.
import {createClient} from "@supabase/supabase-js";
import {snapshot} from "./score-civic.mjs";
const url=process.env.STAGING_SUPABASE_URL;
if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||url.includes("mtllkwmmuqmipavnxqpd"))throw Error("Isolated staging required");
const db=createClient(url,process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
async function ok(query){const {data,error}=await query;if(error)throw error;return data}
const [slug,source]=process.argv.slice(2);
const town=await ok(db.from("municipalities").select("id,government_form").eq("slug",slug).eq("state_code","MA").single());
const evidence=await ok(db.from("data_sources").select("checksum,metadata").eq("id",source).single());
const {review,transparency,fiscal,retrieved_at,municipality_id}=evidence.metadata;
if(!town.government_form || municipality_id!==town.id || !retrieved_at || !/^[a-f0-9]{64}$/.test(evidence.checksum))throw Error("Incomplete or mismatched evidence");
if(transparency&&![transparency.knownAgendaDates,transparency.knownApprovalDates].every(n=>Number.isInteger(n)&&n>=0&&n<=transparency.meetingsTracked))throw Error("Known date denominators required");
const coverage=await ok(db.from("civic_coverage").select("*").eq("municipality_id",town.id).single());
const items=await ok(db.from("civic_items").select("*,civic_events!inner(*)").eq("municipality_id",town.id).is("merged_into",null).eq("published",true).eq("civic_events.published",true));
if(items.length>=1000||items.some(i=>i.civic_events.length>=1000))throw Error("Possible page truncation");
const streets=await ok(db.from("latest_report_index").select("score,resolution").eq("slug",slug).maybeSingle());
const asOf=new Date().toISOString().slice(0,10);
const result=snapshot({items,coverage,form:town.government_form,transparency,fiscal,streets,review,asOf});
const {score,status,components}=result;
await ok(db.from("civic_index_snapshots").insert({...result,municipality_id:town.id,as_of:asOf,data_source_id:source,published:false}));
console.log({slug,asOf,status,score,components,published:false});
