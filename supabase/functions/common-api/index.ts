import {membership,deliver,webhook,mailEvent} from "./services.ts";
import {editorial} from "./drafts.ts";
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {imageSize} from 'npm:image-size@2.0.2';
import {publicPhoto} from './public-photo.ts';
const url=Deno.env.get('SUPABASE_URL')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const allowed=new Set(['https://ourcommon.co','https://www.ourcommon.co','http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:4173']);
import { legacyTypes, reportTypeIds } from "../_shared/report-taxonomy.ts";
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const tokenValid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,'0')).join('');
const hash=async(s:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function receiptToken(idempotency:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(service),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`common-receipt-v1:${idempotency}`)));}
function fail(message:string,status=400):never{throw Object.assign(new Error(message),{status});}
async function limited(bucket:string,max:number,seconds:number){const{data,error}=await db.rpc('consume_rate_limit',{p_bucket:bucket,p_limit:max,p_seconds:seconds});if(error||!data)fail('Too many requests. Please wait before trying again.',429);}
const safeReport='id,created_at,category,status,place_label,issue_id';
function uploadWindowExpired(report: { status: string; created_at: string }) {
 return report.status === 'awaiting_upload' && Date.parse(report.created_at) <= Date.now() - 86_400_000;
}
async function lookupReceipt(id:unknown,token:unknown){if(!uuid(id)||!tokenValid(token))fail('Receipt unavailable.',404);const{data,error}=await db.from('submissions').select('*').eq('id',id).eq('claim_hash',await hash(token)).is('claim_revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle();if(error||!data)fail('Receipt unavailable or revoked.',404);if(uploadWindowExpired(data))fail('The upload window expired. Start a new report.',410);return data;}
async function publishedCase(issueId: string | null) {
 if (!issueId) return null;
 const {data, error} = await db.from('issues').select('public_id,public_details,geo_status')
  .eq('id', issueId).eq('publication_status', 'published').maybeSingle();
 if (error) fail('Could not load the public case. Please retry.', 503);
 return data;
}
async function photoFromStorage(report: {photo_path:string;photo_bytes:number;photo_mime:string}) {
 const {data:blob,error} = await db.storage.from('originals').download(report.photo_path);
 if (error || !blob) fail('Photo upload is not complete. Retry the upload.');
 if (blob.size !== report.photo_bytes || blob.size > 10485760) fail('Uploaded photo size does not match.');
 const bytes = new Uint8Array(await blob.arrayBuffer());
 let dimensions;
 try { dimensions = imageSize(bytes); } catch { fail('Photo could not be decoded.'); }
 const mime = dimensions.type === 'jpg' ? 'image/jpeg' : `image/${dimensions.type}`;
 if (mime !== report.photo_mime || dimensions.width < 200 || dimensions.height < 200 || dimensions.width > 12000 || dimensions.height > 12000) {
  fail('Photo dimensions or actual file type are invalid.');
 }
 return {bytes, mime, orientation: dimensions.orientation};
}
async function preparePublicDerivative(record: {id:string;photo_path:string;photo_bytes:number;photo_mime:string}) {
 const {bytes,mime,orientation} = await photoFromStorage(record);
 let clean;
 try { clean = publicPhoto(bytes, mime, orientation); }
 catch { fail('Choose a complete, still JPEG, PNG, or WebP photo.'); }
 const path = `reports/${await hash(`public-photo:${record.id}`)}`;
 const {error:uploadError} = await db.storage.from('approved').upload(path, clean, {contentType:mime,upsert:true});
 if (uploadError) fail('Could not prepare the report photo. Please retry.', 503);
 return path;
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin');const cors={'Access-Control-Allow-Origin':origin&&allowed.has(origin)?origin:'https://ourcommon.co','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin','Cache-Control':'no-store','Content-Type':'application/json','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
 const send=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
 if(origin&&!allowed.has(origin))return send({error:'Origin not allowed.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return send({error:'POST required.'},405);
 try{
 if(req.headers.has('svix-signature')){await mailEvent(req,db);return send({ok:true})}
 if(req.headers.has('stripe-signature')){await webhook(req,db);return send({ok:true})}
 const multipart=req.headers.get('content-type')?.startsWith('multipart/form-data');
 const limit=multipart ? 10505760 : 20000;
 const length=Number(req.headers.get('content-length')||0);
 if(length>limit || (multipart&&length<=0))fail('Request too large.',413);
 const network=await hash(`${service}:${req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown'}`);await limited(`network:${network}:${Math.floor(Date.now()/3600000)}`,120,3600);
 let userId:string|null=null;const bearer=req.headers.get('authorization');if(bearer){const{data,error}=await db.auth.getUser(bearer.replace(/^Bearer /i,''));if(error||!data.user)fail('Please sign in again.',401);userId=data.user.id;}
 const requireUser=()=>{if(!userId)fail('Sign in is required.',401);return userId!;};
 let evidencePhoto: File | null=null;
 let b;
 if(multipart){
  const form=await req.formData();
  if(form.get('action')!=='community-check')fail('Invalid action.');
  const photo=form.get('photo');
  if(!(photo instanceof File)||photo.size<1||photo.size>10485760)fail('Choose an image up to 10 MB.');
  evidencePhoto=photo;
  const answer=form.get('answer');
  b={action:'community-check',public_id:form.get('public_id'),answer:answer==='true'?true:answer==='false'?false:null,note:form.get('note')};
 }else{
  const raw=await req.text();if(raw.length>limit)fail('Request too large.',413);
  b=JSON.parse(raw);if(!b||typeof b.action!=='string')fail('Invalid action.');
 }
 if(['postal-request','postal-confirm','pulse-vote'].includes(b.action)){
  const uid=requireUser();
  if(!uuid(b.town)||!uuid(b.poll)||typeof b.value!=='string'||b.value.length>300)fail('Invalid request.');
  const {data:poll}=await db.from('pulse_results').select('id').eq('id',b.poll).eq('municipality_id',b.town).gt('ends_at',new Date().toISOString()).maybeSingle();
  if(!poll)fail('No open poll.');
  if(b.action==='pulse-vote'){
   const {error}=await db.rpc('civic_vote',{actor_id:uid,payload:{poll:b.poll,choice:b.value}});
   if(error)fail('Address already used or unverified.',403);
  }else if(b.action==='postal-request'){
   await limited('mail:'+uid,3,86400);
   if(b.value.trim().length<8)fail('Full address required.');
   const {error}=await db.from('civic_addresses').upsert({user_id:uid,municipality_id:b.town,address:b.value.trim(),code_hash:null,address_hash:null,verified_at:null,expires_at:null},{onConflict:'user_id,municipality_id'});
   if(error)fail('Request unavailable.');
  }else{
   await limited('code:'+uid,5,3600);
   const {error}=await db.from('civic_addresses').update({verified_at:new Date().toISOString(),code_hash:null})
    .eq('user_id',uid).eq('municipality_id',b.town).gt('expires_at',new Date().toISOString()).eq('code_hash',await hash('postal:'+b.value.trim())).select('id').single();
   if(error)fail('Invalid code.');
  }
  return send({ok:true});
 }
 if(['civic-follow','checkout','civic-export'].includes(b.action))return send(await membership(db,requireUser(),b));
 if(b.action==='deliver-alerts')return send(await deliver(db,req.headers.get('x-worker-token')||''));
 if(b.action==='civic-response'){
  const actor=requireUser();
  const {data,error}=await db.rpc('civic_response',{actor_id:actor,payload:b.payload});
  if(error)fail('Verified official required.',403);
  return send(data);
 }
 if(['vote-night','return-dashboard','postal-queue','postal-mail','draft-review','draft-queue','draft-create','civic-edit','civic-library','change-civic-flag','pending-sources','review-source'].includes(b.action)){
  const actor=requireUser();
  const sessionClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
   global:{headers:{Authorization:bearer!}},auth:{persistSession:false,autoRefreshToken:false}
  });
  const permission=await sessionClient.rpc('can_review_report_rewards');
  if(permission.error||permission.data!==true)fail('Moderator access with MFA required.',403);
  if(b.action==='vote-night'){
   if(!uuid(b.meeting)||typeof b.active!=='boolean'||!Array.isArray(b.articles))fail('Invalid meeting.');
   const {error}=await db.rpc('update_vote_night',{actor_id:actor,meeting:b.meeting,is_live:b.active,entries:b.articles});
   if(error)fail('Check the approved meeting and articles.');
   return send({saved:true});
  }
  if(b.action==='return-dashboard'){
   if(!uuid(b.town))fail('Choose a town.');
   const [meetings,metrics]=await Promise.all([
    db.from('civic_meetings').select('id,scheduled_at,civic_bodies!inner(name,municipality_id),civic_live(active,articles)').eq('civic_bodies.municipality_id',b.town).order('scheduled_at',{ascending:false}).limit(100),
    db.from('civic_metrics').select('*').eq('municipality_id',b.town).maybeSingle()
   ]);
   if(meetings.error||metrics.error)fail('Could not load town.',503);
   return send({meetings:meetings.data,metrics:metrics.data});
  }
  if(b.action==='postal-queue'){
   const {data,error}=await db.from('civic_addresses').select('id,address,municipalities(name)').not('address','is',null);
   if(error)fail('Unavailable.');return send(data);
  }
  if(b.action==='postal-mail'){
   const key=Deno.env.get('CIVIC_ADDRESS_PEPPER');
   if(!key||typeof b.address!=='string'||b.address.trim().length<8)fail('Postal verification unavailable.');
   const address=b.address.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');
   const code=crypto.randomUUID().replaceAll('-','').slice(0,16);
   const {error}=await db.rpc('mail_civic_code',{actor_id:actor,payload:{id:b.id,original:b.original,hash:await hash(key+':'+address),code:await hash('postal:'+code)}});
   if(error)fail('Unable to verify.');
   return send({code});
  }

  if(b.action.startsWith('draft-'))return send(await editorial(db,actor,b));
  if(b.action==='civic-library'){
   const {data,error}=await db.from('civic_documents').select('id,url,text_extracted,meeting_id').order('last_seen_at',{ascending:false}).limit(30);
   if(error)fail('Archive unavailable.',503);
   return send(data);
  }
  if(b.action==='civic-edit'){
   const {data,error}=await db.rpc('civic_edit',{actor_id:actor,payload:b.payload});
   if(error)fail('Invalid civic record.');
   return send(data);
  }
  if(b.action==='pending-sources'){
   const {data,error}=await db.from('municipal_sources')
    .select('id,url,kind,label,body,platform,municipalities(name),last_http_status,robots_allowed')
    .eq('review_status','pending').order('municipality_id').order('kind').limit(1000);
   if(error)fail('Could not load sources.',503);
   const jobs=await db.from("municipal_sources").select("id,url,kind,municipalities(name),civic_source_runs(outcome,checked_at,meetings,documents)").eq("review_status","approved").order("reviewed_at",{ascending:false});
   if(jobs.error)fail("Could not load collection history.",503);
   return send({collection:jobs.data,sources:data});
  }
  if(b.action==='review-source'){
   if(!uuid(b.id)||!['approved','rejected'].includes(b.status)||typeof b.reason!=='string'||b.reason.trim().length<3||b.reason.length>500)fail('Invalid review.');
   const {error}=await db.rpc('review_municipal_source',{p_actor:actor,p_id:b.id,p_status:b.status,p_reason:b.reason.trim()});
   if(error)fail('Could not review this source. Refresh and retry.',409);
   return send({ok:true});
  }
  if((b.town!==null&&!uuid(b.town))||typeof b.flag!=='string'||(b.enabled!==null&&typeof b.enabled!=='boolean'))fail('Invalid setting.');
  const {error}=await db.rpc('change_civic_flag',{p_actor:actor,p_town:b.town,p_flag:b.flag,p_value:b.enabled});
  if(error)fail('Cannot change setting.');
  return send({ok:true});
 }
 if(b.action==='usage-event'){
  if(!uuid(b.event_id)||!['report_started','town_view','index_view'].includes(b.event_name))fail('Invalid event.');
  await limited(`usage:${network}:${Math.floor(Date.now()/3600000)}`,30,3600);
  const {error}=await db.from('common_launch_events').upsert({id:b.event_id,event_name:b.event_name},{onConflict:'id',ignoreDuplicates:true});
  if(error)fail('Event unavailable.',503);
  return send({recorded:true});
 }
 if(b.action==='support-request'){
  await limited(`support:${network}:${Math.floor(Date.now()/86400000)}`,5,86400);
  if(!['support','takedown'].includes(b.kind)||typeof b.description!=='string'||
   b.description.trim().length<1||b.description.length>2000||
   typeof b.email!=='string'||b.email.length>254||
   (b.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))||
   typeof b.report_url!=='string'||b.report_url.length>1000)fail('Check the support request.');
  const {error}=await db.from('common_support_requests').insert({request_type:b.kind,email:b.email||null,
   report_url:b.report_url||null,description:b.description.trim()});
  if(error)fail('Support request could not be saved. Please retry.',503);
  return send({received:true});
 }
 if(b.action==='delete-account'){
  const uid=requireUser();
  if(b.confirmation!=='DELETE')fail('Type DELETE to confirm account deletion.');
  const {error}=await db.auth.admin.deleteUser(uid);
  if(error)fail('Account deletion could not finish. Retry from your account.',503);
  return send({deleted:true});
 }
 if(b.action==='cleanup-prepare'){
  const uid=requireUser();
  if(!uuid(b.place_id)||!uuid(b.idempotency_key)||b.safe_cleanup!==true)fail('Select a verified place and confirm the safety requirements.');
  const files=[b.before,b.after];
  if(!files.every(file=>file&&['image/jpeg','image/png','image/webp'].includes(file.mime)
    &&Number.isInteger(file.bytes)&&file.bytes>0&&file.bytes<=10485760))fail('Provide two valid images up to 10 MB each.');
  await limited(`cleanup:${uid}:${Math.floor(Date.now()/3600000)}`,6,3600);
  const row={member_id:uid,place_id:b.place_id,idempotency_key:b.idempotency_key,
    before_mime:b.before.mime,before_bytes:b.before.bytes,after_mime:b.after.mime,after_bytes:b.after.bytes};
  let {data,error}=await db.from('cleanup_submissions').insert(row).select('*').single();
  if(error?.code==='23505'){
    const prior=await db.from('cleanup_submissions').select('*').eq('idempotency_key',b.idempotency_key).maybeSingle();
    if(prior.error||!prior.data||!Object.entries(row).every(([key,value])=>prior.data?.[key]===value))
      fail('Cleanup evidence belongs to a different request.',409);
    data=prior.data;error=null;
  }
  if(error||!data)fail('Could not prepare cleanup evidence.',503);
  if(data.state!=='uploading')return send({id:data.id,state:data.state});
  const uploads=await Promise.all(['before','after'].map(async label=>{
    const path=`cleanup/${data.id}/${label}`;
    const upload=await db.storage.from('originals').createSignedUploadUrl(path,{upsert:false});
    if(upload.error||!upload.data)fail('Could not prepare private upload.',503);
    return {path,token:upload.data.token};
  }));
  return send({id:data.id,state:'uploading',uploads});
 }
 if(b.action==='cleanup-finalize'){
  const uid=requireUser();
  if(!uuid(b.id))fail('Cleanup is unavailable.',404);
  const {data,error}=await db.from('cleanup_submissions').select('*').eq('id',b.id).eq('member_id',uid).maybeSingle();
  if(error||!data)fail('Cleanup is unavailable.',404);
  if(data.state!=='uploading')return send({state:data.state});
  const images=await Promise.all(['before','after'].map(label=>photoFromStorage({
    photo_path:`cleanup/${data.id}/${label}`,photo_bytes:data[`${label}_bytes`],photo_mime:data[`${label}_mime`],
  })));
  const fingerprints=await Promise.all(images.map(async image=>hex(await crypto.subtle.digest('SHA-256',image.bytes))));
  if(fingerprints[0]===fingerprints[1])fail('Use two distinct before and after photos.');
  const fingerprint=await hash(fingerprints.sort().join(':'));
  const saved=await db.from('cleanup_submissions').update({state:'pending',evidence_hash:fingerprint})
    .eq('id',data.id).eq('state','uploading');
  if(saved.error)fail(saved.error.code==='23505'?'These photos have already been submitted.':'Could not submit cleanup evidence.',409);
  return send({state:'pending'});
 }
 if(b.action==='cleanup-review-photos'){
  requireUser();
  if(!uuid(b.id))fail('Cleanup evidence unavailable.',404);
  const authClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
    global:{headers:{Authorization:bearer!}},auth:{persistSession:false,autoRefreshToken:false},
  });
  const {data,error}=await authClient.rpc('can_review_cleanup_evidence',{p_id:b.id});
  if(error||!data)fail('Moderator access with authenticator verification is required.',403);
  const paths=['before','after'].map(label=>`cleanup/${b.id}/${label}`);
  const signed=await db.storage.from('originals').createSignedUrls(paths,90);
  if(signed.error||!signed.data?.every(item=>item.signedUrl))fail('Could not open private evidence.',503);
  return send({urls:signed.data.map(item=>item.signedUrl)});
 }
 if(b.action==='claim-assessment'){
  const uid=requireUser();
  if(!uuid(b.id)||!tokenValid(b.token))fail('Assessment receipt unavailable.',404);
  await limited(`assessment-claim:${uid}:${Math.floor(Date.now()/3600000)}`,10,3600);
  const {error}=await db.rpc('claim_space_assessment',{p_id:b.id,p_hash:await hash(b.token),p_user:uid});
  if(error)fail('Assessment receipt unavailable or already claimed.',409);
  return send({claimed:true});
 }
 if(b.action==='assessment-status'){
  if(!uuid(b.id)||!tokenValid(b.token))fail('Assessment receipt unavailable.',404);
  const {data,error}=await db.from('public_space_assessments').select('review_state,user_id')
    .eq('id',b.id).eq('receipt_hash',await hash(b.token)).maybeSingle();
  if(error)fail('Could not check the assessment. Please retry.',503);
  if(!data||(data.user_id&&data.user_id!==userId))fail('Assessment receipt unavailable.',404);
  return send({state:data.review_state,claimed:!!data.user_id});
 }
 if(b.action==='submit-assessment'){
  const options=['clear','concern','unobserved'];
  if(!uuid(b.idempotency_key)||typeof b.town!=='string'||! /^[a-z0-9-]{1,100}$/.test(b.town)
    ||typeof b.place_name!=='string'||b.place_name.trim().length<2||b.place_name.trim().length>120
    ||!['park','playground','path','public facility'].includes(b.place_type)
    ||![b.cleanliness,b.maintenance,b.access].every(value=>options.includes(value))
    ||[b.cleanliness,b.maintenance,b.access].every(value=>value==='unobserved'))fail('Choose a town and at least one observed feature.');
  const mode=b.assessment_mode??'structured';
  if(!['structured','positive'].includes(mode))fail('Choose a supported observation type.');
  if(mode==='positive'&&[b.cleanliness,b.maintenance,b.access].some(value=>value==='concern'))
    fail('Use a structured assessment when you observed a concern.');
  const rubric = new Map([['good',100],['minor',75],['moderate',50],['significant',25],['severe',0]]);
  const earlyScore = b.early_condition == null || b.early_condition === '' ? null : rubric.get(b.early_condition);
  if(earlyScore===undefined || (earlyScore!==null && (mode!=='structured'||!b.sampling_unit_id)))
    fail('Choose a supported condition rating for a scheduled assessment.');
  await limited(`assessment:${userId??network}:${Math.floor(Date.now()/3600000)}`,10,3600);
  const token=await receiptToken('assessment:'+b.idempotency_key);
  const receiptHash=await hash(token);
  const {data:town,error:townError}=await db.from('municipalities').select('id').eq('slug',b.town).maybeSingle();
  if(townError)fail('Could not check the town. Please retry.',503);
  if(!town)fail('Choose a supported community.',404);
  let linkedIssue:string|null=null;
  if(b.linked_public_issue){
    if(!uuid(b.linked_public_issue))fail('Choose a valid public issue.');
    const linked=await db.from('issues').select('id').eq('public_id',b.linked_public_issue)
      .eq('municipality_id',town.id).eq('publication_status','published').maybeSingle();
    if(linked.error)fail('Could not check the linked public issue. Please retry.',503);
    if(!linked.data)fail('The linked issue is unavailable in this town.',404);
    linkedIssue=linked.data.id;
  }
  let sampledUnit:{id:string;name:string;place_type:string;accessibility_applicable:boolean}|null=null;
  if(b.sampling_unit_id){
    if(!uuid(b.sampling_unit_id))fail('Choose a verified sampling unit.');
    const units=await db.rpc('active_index_sampling_units',{p_town_slug:b.town});
    if(units.error)fail('Could not check the sampling schedule. Please retry.',503);
    sampledUnit=units.data.find((unit:{id:string})=>unit.id===b.sampling_unit_id)??null;
    if(!sampledUnit)fail('This unit is not on the active sampling schedule.');
    if(!sampledUnit.accessibility_applicable&&b.access!=='unobserved')fail('Access is not part of this unit’s assessment.');
  }
  const fields={idempotency_key:b.idempotency_key,user_id:userId,municipality_id:town.id,
    place_name:sampledUnit?.name??b.place_name.trim(),place_type:sampledUnit?.place_type??b.place_type,
    sampling_unit_id:sampledUnit?.id??null,linked_issue_id:linkedIssue,assessment_mode:mode,cleanliness:b.cleanliness,maintenance:b.maintenance,access:b.access,early_condition_score:earlyScore,receipt_hash:receiptHash};
  const {data,error}=await db.from('public_space_assessments').insert(fields).select('id').single();
  if(!error)return send({id:data.id,token,state:'pending_review'},201);
  if(error.code==='23505'){
    const prior=await db.from('public_space_assessments').select('id,user_id,municipality_id,place_name,place_type,cleanliness,maintenance,access,review_state,sampling_unit_id,assessment_mode,linked_issue_id,early_condition_score')
      .eq('idempotency_key',b.idempotency_key).eq('receipt_hash',receiptHash).maybeSingle();
    if(prior.error)fail('Could not check the assessment. Please retry.',503);
    if(prior.data&&(['user_id','municipality_id','place_name','place_type','cleanliness','maintenance','access','sampling_unit_id','assessment_mode','linked_issue_id','early_condition_score'] as const)
      .every(key=>prior.data?.[key]===fields[key]))return send({id:prior.data.id,token,state:prior.data.review_state});
    fail('The assessment has already been submitted with different details.',409);
  }
  fail('Could not save the assessment. Please retry.',503);
 }
 if(b.action==='intake'){
 await limited(`intake:${network}:${Math.floor(Date.now()/3600000)}`,10,3600);
 if(!uuid(b.idempotency_key)||typeof b.lat!=='number'||typeof b.lng!=='number'||!Number.isFinite(b.lat)||!Number.isFinite(b.lng)||b.lat< -90||b.lat>90||b.lng< -180||b.lng>180)fail('Choose a valid issue location.');
 if(typeof b.note!=='string'||b.note.length>500||typeof b.place_label!=='string'||b.place_label.trim().length<2||b.place_label.length>200||!(typeof b.category === "string" && (Object.hasOwn(legacyTypes,b.category) || reportTypeIds.has(b.category))))fail('Invalid report details.');
 if(/downed.{0,15}(line|wire)|live.{0,10}wire|\bfire\b|\binjur(y|ies|ed)\b|immediate.{0,15}danger|anaphyla(?:xis|ctic)|severe.{0,15}allergic.{0,10}reaction|(?:trouble|difficulty).{0,10}breathing/i.test(b.note))fail('This may be an emergency. Move to safety and contact emergency services; Common does not dispatch help.');
 if(!['image/jpeg','image/png','image/webp'].includes(b.mime)||!Number.isInteger(b.bytes)||b.bytes<1||b.bytes>10485760)fail('Invalid photo type or size.');
 const token=await receiptToken(b.idempotency_key);let{data:record,error}=await db.from('submissions').select('*').eq('idempotency_key',b.idempotency_key).maybeSingle();if(error)fail('Could not check submission. Please retry.',503);
 if(record&&(record.claim_revoked_at||record.user_id!==userId))fail('This report belongs to a different session.',403);
 if(!record){const id=crypto.randomUUID();const path=`${id}/original`;const{data,error}=await db.from('submissions').insert({id,idempotency_key:b.idempotency_key,user_id:userId,point:`SRID=4326;POINT(${b.lng} ${b.lat})`,place_label:b.place_label.trim(),category:b.category,note:b.note,photo_path:path,photo_mime:b.mime,photo_bytes:b.bytes,claim_hash:await hash(token)}).select('*').single();if(error){if(error.code==='23505')fail('A matching request is being saved. Retry to retrieve it.',409);fail('Report could not be saved. Please retry.',503);}record=data;}
 if(uploadWindowExpired(record))fail('The upload window expired. Start a new report.',410);
 if(record.status!=='awaiting_upload')return send({id:record.id,token,status:record.status});
 const{data,error:uploadError}=await db.storage.from('originals').createSignedUploadUrl(record.photo_path,{upsert:false});if(uploadError||!data)fail('Could not prepare private upload. Retry safely.',503);return send({id:record.id,token,status:record.status,path:record.photo_path,upload_token:data.token});
 }
 if(b.action==='pending-photo'||b.action==='pending-decision'){
  const reviewer=requireUser();
  if(!uuid(b.id))fail('Invalid report.');
  const sessionClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
   global:{headers:{Authorization:bearer!}},auth:{persistSession:false,autoRefreshToken:false}
  });
  const {data:allowedReview,error:reviewError}=await sessionClient.rpc('can_review_pending_report',{p_id:b.id});
  if(reviewError||!allowedReview)fail('Independent moderator access required.',403);
  const {data:record,error:recordError}=await db.from('submissions').select('*').eq('id',b.id).single();
  if(recordError||!record)fail('Report unavailable.',404);
  if(b.action==='pending-photo'){
   const {data,error}=await db.storage.from('originals').createSignedUrl(record.photo_path,120);
   if(error)fail('Photo unavailable.',404);
   return send({url:data.signedUrl});
  }
  if(typeof b.publish!=='boolean'||typeof b.reason!=='string'||b.reason.trim().length<1||b.reason.length>500)fail('Enter a review reason.');
  if(b.publish&&record.issue_id===null&&(typeof b.source!=='string'||!/^https:\/\/[^\s]+$/.test(b.source)||b.source.length>1000))fail('Enter an official responsibility source URL.');
  const path=b.publish&&(record.issue_id!==null||(b.share_details===true&&record.requested_public_details))?await preparePublicDerivative(record):null;
  const {error}=await db.rpc('moderate_pending_report',{p_id:b.id,p_reviewer:reviewer,p_publish:b.publish,p_reason:b.reason,
   p_source:b.publish&&record.issue_id===null?b.source:null,p_derivative:path});
  if(error)fail('Review was not saved. Confirm the municipality and evidence, or keep the report pending.',409);
  return send({reviewed:true});
 }
 if(b.action==='finalize'){
  const record=await lookupReceipt(b.id,b.token);
  if(record.status!=='awaiting_upload')return send({id:record.id,status:record.status});
  if(b.publish===true&&b.accepted_terms!==true)fail('Agree to the Terms of Service before submitting your report.');
  await photoFromStorage(record);
  if(b.public_details===true&&b.photo_use_acknowledged===true&&b.accepted_terms===true){
   const {error}=await db.from('submissions').update({requested_public_details:true}).eq('id',record.id).eq('status','awaiting_upload');
   if(error)fail('Could not save photo consent. Retry safely.',503);
  }
  const{error}=await db.rpc('finalize_submission',{p_id:record.id});
  if(error)fail('Could not finalize the report. Retry safely.',503);
  return send({id:record.id,status:'under_review'});
 }
 if(b.action==='track'){
 await limited(`track:${network}:${Math.floor(Date.now()/3600000)}`,40,3600);const r=await lookupReceipt(b.id,b.token);
 const publicCase=await publishedCase(r.issue_id);
 return send({...Object.fromEntries(safeReport.split(',').map(k=>[k,r[k]])),public_case:publicCase});
 }
 if(b.action==='share-details'){
 await limited(`share-details:${network}:${Math.floor(Date.now()/3600000)}`,10,3600);
 let record;
 if(b.token) record=await lookupReceipt(b.id,b.token);
 else {
  const uid=requireUser();if(!uuid(b.id))fail('Receipt unavailable.',404);
  const {data,error}=await db.from('submissions').select('*').eq('id',b.id).eq('user_id',uid).maybeSingle();
  if(error||!data)fail('Receipt unavailable.',404);record=data;
 }
 const publicCase=await publishedCase(record.issue_id);
 if(record.status!=='accepted'||publicCase?.geo_status!=='reported_unverified')fail('Report is unavailable for sharing.',404);
 if(publicCase.public_details)return send({public_case:publicCase});
 if(b.photo_use_acknowledged!==true)fail('Confirm that you want to publish your photo and description.');
 if(record.details_review_outcome==='withheld')fail('These report details were withheld during review.',409);
 if(!record.details_review_requested_at){
  const {error}=await db.from('submissions').update({details_review_requested_at:new Date().toISOString()})
   .eq('id',record.id).is('details_review_requested_at',null);
  if(error)fail('Could not request review. Please retry.',503);
 }
 return send({public_case:publicCase,review_requested:true});
 }
 if(b.action==='claim'){
 const uid=requireUser();if(!uuid(b.id)||!tokenValid(b.token))fail('Invalid receipt.',404);await limited(`claim:${uid}:${Math.floor(Date.now()/3600000)}`,10,3600);const{error}=await db.rpc('claim_submission',{p_id:b.id,p_hash:await hash(b.token),p_user:uid});if(error)fail('Receipt unavailable or already claimed.',409);return send({claimed:true});
 }
 if(b.action==='my-reports'||b.action==='owner-receipt'){
 const uid=requireUser();let query=db.from('submissions').select(safeReport).eq('user_id',uid).order('created_at',{ascending:false}).limit(200);if(b.action==='owner-receipt'){if(!uuid(b.id))fail('Receipt unavailable.',404);query=query.eq('id',b.id);}const{data,error}=await query;if(error)fail('Could not load reports.',503);
 if(b.action==='owner-receipt'){
  const report=data?.[0];if(!report)fail('Receipt unavailable.',404);
  return send({...report,public_case:await publishedCase(report.issue_id)});
 }
 return send(data);
 }
 if(b.action==='coverage-request'){
 if(!uuid(b.municipality_id))fail('Invalid municipality.');await limited(`coverage:${network}`,5,86400);const{error}=await db.from('coverage_requests').insert({municipality_id:b.municipality_id});if(error)fail('Could not record coverage request.',503);return send({recorded:true});
 }
 if(b.action==='geocode'){
 if(typeof b.q!=='string'||b.q.trim().length<3||b.q.length>200)fail('Enter a street and city.');await limited('geocoder-global-second',1,1);await limited(`geocode:${network}`,25,3600);
 const provider=Deno.env.get('GEOCODER_BASE_URL');if(!provider||!provider.startsWith('https://'))fail('Address search is not configured yet. Use coordinates or move the map pin.',503);const q=encodeURIComponent(b.q);const r=await fetch(`${provider}?format=jsonv2&countrycodes=us&addressdetails=1&limit=15&q=${q}`,{headers:{'User-Agent':'Common/0.1 (https://ourcommon.co)','Accept-Language':'en'}});if(!r.ok)fail('Address search is unavailable. Enter coordinates or move the map pin.',503);const list=await r.json();return send(list.filter((p:{address?:{state?:string}})=>['Massachusetts','New Jersey','North Carolina'].includes(p.address?.state??'')).slice(0,5).map((p:{display_name:string;lat:string;lon:string})=>({label:p.display_name,lat:Number(p.lat),lng:Number(p.lon)})));
 }
 if(b.action==='issue-list-photos'){
  if(!Array.isArray(b.public_ids)||b.public_ids.length<1||b.public_ids.length>40||!b.public_ids.every(uuid))fail('Invalid public case list.');
  const {data:issues,error:issueError}=await db.from('issues').select('id,public_id')
   .in('public_id',b.public_ids).eq('publication_status','published')
   .or('geo_status.eq.reported_unverified,and(geo_status.eq.eligible_verified,media_approved.eq.true)');
  if(issueError)fail('Could not load public photos.',503);
  if(!issues.length)return send({});
  const {data:media,error:mediaError}=await db.from('media').select('issue_id,derivative_path')
   .in('issue_id',issues.map(issue=>issue.id)).eq('privacy_status','approved')
   .not('derivative_path','is',null).order('created_at').order('id');
  if(mediaError)fail('Could not load public photos.',503);
  const paths=new Map<string,string>();
  for(const photo of media){if(photo.issue_id&&photo.derivative_path&&!paths.has(photo.issue_id))paths.set(photo.issue_id,photo.derivative_path);}
  if(!paths.size)return send({});
  const {data:urls,error:signError}=await db.storage.from('approved').createSignedUrls([...new Set(paths.values())],3600);
  if(signError)fail('Could not load public photos.',503);
  const signedByPath=new Map(urls.map(photo=>[photo.path,photo.signedUrl]));
  return send(Object.fromEntries(issues.flatMap(issue=>{
   const path=paths.get(issue.id);
   const signed=path&&signedByPath.get(path);
   return signed?[[issue.public_id,signed]]:[];
  })));
 }
 if(b.action==='issue'){
 if(!uuid(b.public_id))fail('Issue not found.',404);const{data:issue}=await db.from('issues').select('id,public_id,title,category,public_location,public_note,first_reported_at,verified_fixed_at,maintenance_status,agency_status,verification_status,routing_delivery_status,reopened_at,town:municipalities(slug,name)').eq('public_id',b.public_id).eq('publication_status','published').or('geo_status.eq.reported_unverified,and(geo_status.eq.eligible_verified,media_approved.eq.true)').maybeSingle();if(!issue)fail('Issue not found or not public.',404);
 const [history,media,observation,check] = await Promise.all([
   db.from('issue_events').select('id,created_at,public_summary,evidence_type').eq('issue_id',issue.id).eq('public_visible',true).order('created_at'),
   db.from('media').select('derivative_path').eq('issue_id',issue.id).eq('privacy_status','approved').not('derivative_path','is',null),
   db.from('index_issue_events').select('occurred_at,severity').eq('issue_id',issue.id).in('kind',['verified_open','verified_reopened']).is('invalidated_at',null).order('occurred_at',{ascending:false}).limit(1).maybeSingle(),
   db.from('community_checks').select('created_at').eq('issue_id',issue.id).eq('review_status','accepted').order('created_at',{ascending:false}).limit(1).maybeSingle(),
 ]);
 const photos:string[]=[];
 for(const m of media.data||[]){const{data}=await db.storage.from('approved').createSignedUrl(m.derivative_path,300);if(data)photos.push(data.signedUrl);}
 const recent=observation.error||check.error ? null : Math.max(Date.parse(issue.first_reported_at),
   observation.data ? Date.parse(observation.data.occurred_at) : 0,check.data ? Date.parse(check.data.created_at) : 0);
 const unresolved=issue.maintenance_status!=='verified_fixed';
 const warning=unresolved&&observation.data&&['high','critical_non_emergency'].includes(observation.data.severity)
   ? { observed_at:observation.data.occurred_at } : null;
 return send({issue,events:history.data||[],photos,warning,
   needs_followup:unresolved&&recent!==null&&Date.now()-recent>7*86400000});
 }
 if(b.action==='community-check'){
  const uid=userId;
  if(!uuid(b.public_id)||typeof b.answer!=='boolean'||(b.note!=null&&(typeof b.note!=='string'||b.note.length>500)))fail('Invalid check.');
  await limited(`checks:${uid??network}`,12,86400);
  const args={p_public_id:b.public_id,p_user:uid,p_guest_key:uid?null:await hash(`guest-check:${network}:${b.public_id}`),p_answer:b.answer,p_note:b.note??null};
  let path: string | null=null;
  let result;
  if(evidencePhoto){
    const bytes=new Uint8Array(await evidencePhoto.arrayBuffer());
    const mime=evidencePhoto.type;
    let clean;
    try {
      const size=imageSize(bytes);
      if(size.width<200||size.height<200||size.width>12000||size.height>12000)fail('Photo dimensions are invalid.');
      clean=publicPhoto(bytes,mime,size.orientation);
    } catch {fail('Choose a complete JPEG, PNG, or WebP photo of at least 200 by 200 pixels.');}
    const photoId=crypto.randomUUID();
    path=`verification/${photoId}`;
    const saved=await db.storage.from('originals').upload(path,clean,{contentType:mime,upsert:false});
    if(saved.error)fail('Could not save the private photo. Please retry.',503);
    result=await db.rpc('submit_release_check',{...args,p_photo_id:photoId});
    if(result.error?.code && /^[0-9A-Z]{5}$/.test(result.error.code))await db.storage.from('originals').remove([path]);
  }else result=await db.rpc('submit_release_check',{...args,p_photo_id:null});
  const {error}=result;
  if(error?.code==='23505')fail('You have already submitted this check for the current case phase.',409);
  if(error?.code==='42501')fail('You cannot verify a report you submitted.',403);
  if(error)fail('Could not save this check.',409);
  return send({pending_review:true});
 }
 if(b.action==='verification-review-photo'){
  requireUser();
  if(!uuid(b.id))fail('Private evidence unavailable.',404);
  const reviewer=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
    global:{headers:{Authorization:bearer!}},auth:{persistSession:false,autoRefreshToken:false},
  });
  const permission=await reviewer.rpc('can_review_verification_photo',{p_id:b.id});
  if(permission.error||!permission.data)fail('Independent moderator access with MFA is required.',403);
  const {data}=await db.from('community_checks').select('private_photo_id').eq('id',b.id).single();
  if(!data?.private_photo_id)fail('Private evidence unavailable.',404);
  const signed=await db.storage.from('originals').createSignedUrl(`verification/${data.private_photo_id}`,90);
  if(signed.error||!signed.data)fail('Could not open private evidence.',503);
  return send({url:signed.data.signedUrl});
 }
 fail('Action not available.',404);
 }catch(e){const error=e as Error&{status?:number};return send({error:error.status?error.message:'The request could not be completed. Please retry.'},error.status||500);}
});
