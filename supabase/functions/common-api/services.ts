import {digest,type Job} from "../_shared/digest.ts";
import {Webhook} from "npm:svix@1.64.1";
import Stripe from "npm:stripe@18.5.0";
import type {SupabaseClient} from "npm:@supabase/supabase-js@2.118.0";
import {entitlement,exportCell} from "../_shared/tiers.ts";
function env(key:string){
 const value=Deno.env.get(key);
 if(!value)throw Error("Missing server configuration");
 return value;
}
const stripe=()=>new Stripe(env("STRIPE_SECRET_KEY"),{httpClient:Stripe.createFetchHttpClient()});
const price=(tier:string)=>env(tier==="plus"?"STRIPE_PLUS_PRICE":"STRIPE_PRO_PRICE");
export async function webhook(req:Request,db:SupabaseClient){
 const client=stripe();
 const event=await client.webhooks.constructEventAsync(await req.text(),req.headers.get("stripe-signature")||"",env("STRIPE_WEBHOOK_SECRET"),undefined,Stripe.createSubtleCryptoProvider());
 if(!event.type.startsWith("customer.subscription."))return;
 const sub=await client.subscriptions.retrieve((event.data.object as Stripe.Subscription).id);
 const {tier,member}=sub.metadata;
 if(!member||!["plus","pro"].includes(tier))return;
 const active=["active","trialing"].includes(sub.status)&&sub.items.data.some(i=>i.price.id===price(tier));
 const {error}=await db.from("civic_subscriptions").upsert({subscription_id:sub.id,member_id:member,tier,active,updated_at:new Date().toISOString()});
 if(error)throw error;
}
async function enabled(db:SupabaseClient,town:string,feature:string){
 const {data}=await db.rpc("civic_enabled_for",{town,feature});return data===true;
}
export async function membership(db:SupabaseClient,uid:string,b:Record<string,any>){
 if(b.action==="civic-follow"){
  const {data,error}=await db.rpc("civic_follow",{actor_id:uid,payload:b});
  if(error)throw error;return data;
 }
 const tier=entitlement(b.tier,await enabled(db,b.town,"plus_enabled"),await enabled(db,b.town,"pro_enabled"));
 if(!tier)throw Error("Disabled");
 if(b.action==="checkout"){
  const {data:eligible}=await db.from("civic_billing_eligibility").select("member_id").eq("member_id",uid).maybeSingle();
  if(!eligible)throw Error("Billing review required");
  const client=stripe();
  const plan=await client.prices.retrieve(price(tier));
  if(tier==="plus"&&(plan.currency!=="usd"||plan.unit_amount!==10000||plan.recurring?.interval!=="year"||plan.recurring.interval_count!==1))throw Error("Unexpected price");
  const session=await client.checkout.sessions.create({mode:"subscription",client_reference_id:uid,
    subscription_data:{metadata:{member:uid,tier}},line_items:[{price:plan.id,quantity:1}],
    success_url:"https://ourcommon.co/#/my-reports",cancel_url:"https://ourcommon.co/#/my-reports"});
  return {url:session.url};
 }
 const {data:pro}=await db.from("civic_subscriptions").select("subscription_id").eq("member_id",uid).eq("tier","pro").eq("active",true).limit(1);
 if(tier!=="pro"||!pro?.length)throw Error("Pro required");
 const {data:items,error}=await db.from("civic_items").select("title,summary,proposed_on,civic_threads!inner(published)").eq("civic_threads.published",true).eq("municipality_id",b.town).eq("published",true).is("merged_into",null);
 if(error)throw error;
 return {csv:["Title,Summary,Date",...items.map(i=>[i.title,i.summary,i.proposed_on].map(exportCell).join(","))].join("\r\n")};
}

export async function mailEvent(req:Request,db:SupabaseClient){
 const event=new Webhook(env("RESEND_WEBHOOK_SECRET")).verify(await req.text(),Object.fromEntries(req.headers.entries())) as {type:string;data:{email_id:string}};
 const field=event.type==="email.opened"?"opened_at":event.type==="email.clicked"?"clicked_at":null;
 if(field&&event.data.email_id){
  const {error}=await db.from("civic_outbox").update({[field]:new Date().toISOString()}).eq("provider_id",event.data.email_id).is(field,null);
  if(error)throw error;
 }
}
export async function deliver(db:SupabaseClient,token:string){
 if(token!==env("CIVIC_WORKER_TOKEN"))throw Error("Unauthorized");
 const {data,error}=await db.from("civic_due").select("*").order("created_at").order("id").limit(500);
 if(error)throw error;
 let sent=0;
 const groups=new Map<string,Job[]>();
 for(const item of data as Job[]){
  const jobs=groups.get(item.member_id)??[];
  jobs.push(item);groups.set(item.member_id,jobs);
 }
 for(const [member,jobs] of groups){
  const {data:{user}}=await db.auth.admin.getUserById(member);
  if(!user?.email_confirmed_at||!user.email)continue;
  const {data:slot,error:claim}=await db.rpc("claim_digest",{member,jobs:jobs.map(j=>j.id)});
  if(claim)throw claim;
  if(!slot)continue;
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{
   Authorization:"Bearer "+env("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":member+"-"+slot.day},
   body:JSON.stringify({from:env("CIVIC_FROM"),to:[user.email],...digest(jobs,slot)})});
  if(!response.ok)throw Error("Delivery failed");
  const {id}=await response.json();
  if(!id)throw Error("Missing delivery receipt");
  const result=await db.rpc("finish_digest",{member,delivery_day:slot.day,provider:id});
  if(result.error)throw result.error;
  sent++;
 }
 return {sent};
}
