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
const messages:Record<string,string>={agenda:"A board agenda was posted",permit:"A permit item was posted",zoning:"A zoning item was posted",meeting:"A meeting was scheduled",vote:"A vote was recorded",status:"An item changed",recap:"A meeting recap is available",street:"A street report was closed"};
export async function deliver(db:SupabaseClient,token:string){
 if(token!==env("CIVIC_WORKER_TOKEN"))throw Error("Unauthorized");
 const {data,error}=await db.from("civic_outbox").select("*").is("sent_at",null).order("created_at").limit(50);
 if(error)throw error;
 let sent=0;
 for(const job of data){
  const {data:p}=await db.from("member_community_preferences").select("civic_alerts").eq("user_id",job.member_id).single();
  const {data:subs}=await db.from("civic_subscriptions").select("tier").eq("member_id",job.member_id).eq("active",true);
  const canMail=p?.civic_alerts&&(await Promise.all((subs??[]).filter(s=>s.tier==="pro"||!["agenda","permit","zoning"].includes(job.topic)).map(s=>enabled(db,job.municipality_id,s.tier+"_enabled")))).some(Boolean);
  if(canMail){
    const {data:{user}}=await db.auth.admin.getUserById(job.member_id);
    if(!user?.email_confirmed_at||!user.email)continue;
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":job.id},
      body:JSON.stringify({from:env("CIVIC_FROM"),to:[user.email],subject:messages[job.topic],
      text:messages[job.topic]+"\nhttps://ourcommon.co/#"+job.path+"\nTurn off civic alerts at https://ourcommon.co/#/my-reports"})});
    if(!response.ok)throw Error("Delivery failed");
    sent++;
  }
  const result=await db.from("civic_outbox").update({sent_at:new Date().toISOString()}).eq("id",job.id);
  if(result.error)throw result.error;
 }
 return {sent};
}