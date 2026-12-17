import {stagingTarget} from "./staging-target.mjs";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, stat, readdir } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const agent = "CommonBot/0.1 (+https://ourcommon.co/bot)";
const directory = "https://www.mma.org/members/member-communities/city-and-town-websites/";
const archive = "output/common-private";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const exec = promisify(execFile);

export function policy(text) {
  const groups = [];
  let group;
  for (const line of text.split(/\r?\n/)) {
    const match = line.split("#")[0].trim().match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const key=match[1].toLowerCase(), value=match[2].trim();
    if (key==="user-agent") {
      if (!group || group.rules.length) groups.push(group={agents:[], rules:[]});
      group.agents.push(value.toLowerCase());
    } else if (group) group.rules.push([key,value]);
  }
  const named=groups.filter(g=>g.agents.some(a=>a && "commonbot".startsWith(a)));
  const rules=(named.length?named:groups.filter(g=>g.agents.includes("*"))).flatMap(g=>g.rules);
  return {
    delay: Math.max(1,...rules.filter(([k])=>k==="crawl-delay").map(([,v])=>Number(v)||1))*1000,
    allowed(path) {
      const matches=rules.filter(([k,v])=>{
        if (!v || !["allow","disallow"].includes(k)) return false;
        const pattern=v.replace(/\$$/,"").split("*").map(s=>s.replace(/[.*+?^$()|[\]\\{}]/g,"\\$&")).join(".*");
        return new RegExp("^"+pattern+(v.endsWith("$")?"$":"")).test(path);
      });
      matches.sort((a,b)=>b[1].length-a[1].length || a[0].localeCompare(b[0]));
      return matches[0]?.[0]!=="disallow";
    }
  };
}
const last=new Map(), permissions=new Map();
async function request(u,delay=1000,validators={}) {
  const host=u.hostname;
  if(u.protocol!=="https:" || u.port || u.username || u.password || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) throw Error("Invalid URL");
  const {address}=await lookup(host,{family:4});
  if(/^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|2[2-5]\d)\./.test(address)) throw Error("Nonpublic host");
  while(Date.now()-(last.get(host)||0)<delay) await sleep(delay-(Date.now()-last.get(host)));
  last.set(host,Date.now());
  const {stdout}=await exec("curl",["-q","-sS","--proto","=https","--resolve",host+":443:"+address,"-A",agent,
    ...Object.entries(validators).flatMap(([key,value])=>["-H",key+": "+value]),"--max-time","35","--max-filesize","25000000","-w","\n%header{etag}\n%header{last-modified}\n%{http_code}\n%{redirect_url}",u.href],
    {env:{PATH:process.env.PATH,SYSTEMROOT:process.env.SYSTEMROOT},encoding:"buffer",windowsHide:true,maxBuffer:25100000});
  const end=stdout.lastIndexOf(10),start=stdout.lastIndexOf(10,end-1);
  const lm=stdout.lastIndexOf(10,start-1),et=stdout.lastIndexOf(10,lm-1);
  const body=stdout.subarray(0,et),checksum=hash(body),retrieved_at=new Date().toISOString();
  const record={etag:stdout.subarray(et+1,lm).toString(),last_modified:stdout.subarray(lm+1,start).toString(),url:u.href,status:Number(stdout.subarray(start+1,end).toString()),redirect:stdout.subarray(end+1).toString(),checksum,retrieved_at};
  await writeFile(archive+"/"+checksum,body);
  await writeFile(archive+"/"+hash(JSON.stringify(record))+".json",JSON.stringify(record));
  return {...record,text:body.toString()};
}
export async function fetchPage(u,depth=0,validators={}){
  if(depth>3) throw Error("Redirect limit");
  if(!permissions.has(u.origin)) permissions.set(u.origin,(async()=>{
    let r=await request(new URL("/robots.txt",u));
    for(let i=0;i<4 && r.redirect && r.status>=300 && r.status<400;i++){
      const next=new URL(r.redirect);
      if(!next.pathname.endsWith("/robots.txt")||next.hostname.replace(/^www\./,"")!==u.hostname.replace(/^www\./,""))throw Error("Review robots.txt redirect");
      r=await request(next);
    }
    if([404,410].includes(r.status)) return policy("");
    if(r.status!==200 || /<html/i.test(r.text)) throw Error("robots.txt unavailable ("+r.status+")");
    return policy(r.text);
  })());
  const robots=await permissions.get(u.origin);
  if(!robots.allowed(u.pathname+u.search)) throw Error("Blocked by robots.txt");
  const response=await request(u,robots.delay,validators);
  if(response.status===304)return response;
  if(response.status>=300 && response.status<400 && response.redirect){
    const next=new URL(response.redirect);
    if(next.hostname.replace(/^www\./,"")!==u.hostname.replace(/^www\./,"")) throw Error("Review cross-domain redirect");
    return fetchPage(next,depth+1);
  }
  if(response.status!==200) throw Error("HTTP "+response.status);
  if(/<title[^>]*>[^<]*(captcha|just a moment|access denied|attention required)/i.test(response.text)) throw Error("Access challenge");
  return response;
}

export function platform(url,text=""){
  const s=(url+" "+text).toLowerCase();
  return Object.entries({
    legistar:/legistar/,granicus:/granicus/,civicclerk:/civicclerk|civicplus\.media/,boarddocs:/boarddocs/,
    primegov:/primegov/,escribe:/escribemeetings/,novus:/novusagenda/,laserfiche_weblink:/laserfiche|\/weblink\//,
    municode_meetings:/municodemeetings|municodeweb/,ecode360:/ecode360/,civicplus_agendacenter:/agendacenter|civicplus/
  }).find(([,pattern])=>pattern.test(s))?.[0]??"unknown";
}
export function links(page){
  const result=[];
  const html=page.text.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
  for(const m of html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|<loc>\s*([^<]+)\s*<\/loc>/gi)){
    try{
      const u=new URL((m[1]||m[3]).trim().replaceAll("&amp;","&"),page.url);
      if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.port||/login|signin|logout/i.test(u.href)) continue;
      u.hash="";
      const label=(m[2]||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
      result.push({url:u.href,label});
    }catch{/* Ignore malformed links. */}
  }
  return result;
}
const kinds={
  agendas:/agenda/i,minutes:/minutes/i,meeting_portal:/public meetings|meeting calendar|meeting portal|legistar|civicclerk/i,
  video:/meeting.?video|watch.{0,12}meeting|webcast|video archive|meeting.?recording/i,budget:/budget/i,
  warrant_or_docket:/warrant|docket/i,annual_report:/annual.?report/i,records_portal:/public.{0,5}record|records.?request/i,
  bylaws_or_code:/by.?law|ordinance|town.?code|city.?code|ecode360/i
};
export function classify(page){
  const found=new Map();
  for(const {url,label} of links(page)){
    if(url===page.url || /(?:calendar\.aspx\?eid|civicalerts|alertcenter|\/news\/|budget-award|budget-coordination-committee)/i.test(url)) continue;
    const text=label+" "+url;
    for(const [kind,pattern] of Object.entries(kinds)){
      if(!pattern.test(text)) continue;
      if(/agendas|minutes/.test(kind)&&/^\s*(?:\d+|[a-f0-9-]{20,})\s*$/i.test(label)) continue;
      const body=Object.entries({select_board:/select.?board|selectmen/i,city_council:/city.?council/i,town_meeting:/town.?meeting/i,
        planning_board:/planning.?board/i,school_committee:/school.?committee/i,finance_committee:/finance.?committee/i,zba:/zoning.?board|zba/i})
        .find(([,re])=>re.test(text))?.[0]??"other";
      const key=kind+"|"+body;
      if(!found.has(key) || url.length<found.get(key).url.length) found.set(key,{url,kind,body,label:label.slice(0,160)||null,platform:platform(url)});
    }
  }
  return [...found.values()];
}

function evidence({url,retrieved_at,checksum,status}) {return {url,retrieved_at,checksum,status}}
async function replay(page){
  const text=await readFile(archive+"/"+page.checksum);
  if(hash(text)!==page.checksum) throw Error("Archive checksum mismatch");
  return {...page,text:text.toString()};
}
async function inspect(town,official,dir,cached){
  const sources=[],gaps=[];
  if(!official) return {town,sources,gaps:["No directory match"]};
  const site=new URL(official);
  site.protocol="https:";
  const root={kind:"official_site",body:"other",label:town,url:official,platform:platform(official),source:evidence(dir)};
  sources.push(root);
  for(const path of [site.href,new URL("/sitemap.xml",site).href]){
    try{
      if(cached && !cached.length) continue;
      const page=cached ? await replay(cached.shift()) : await fetchPage(new URL(path));
      if(path===site.href){
        root.url=page.url;
        root.platform=platform(page.url,page.text);
        root.home=evidence(page);
      }
      for(const row of classify(page)){
        const prior=sources.find(s=>s.kind===row.kind && s.body===row.body);
        if(!prior) sources.push({...row,source:evidence(page)});
        else if(row.url.length<prior.url.length && !prior.label) Object.assign(prior,row,{source:evidence(page)});
      }
    }catch(e){
      if(cached) throw e;
      const msg=e.code ? "Request failed "+e.code : e.message;
      gaps.push((path===site.href?"Home: ":"Sitemap: ")+msg);
      if(msg.includes("robots.txt unavailable")) break;
    }
  }
  for(const k of Object.keys(kinds)) if(!sources.some(s=>s.kind===k)) gaps.push(k);
  return {town,sources,gaps};
}
const quote=s=>'"'+s.replaceAll('"','""')+'"';
export function reports(rows){
  const lines=["Town,Website,Agendas & minutes,Budget docs,Platform,Gaps"];
  for(const {town,sources,gaps} of rows){
    const urls=(...kinds)=>[...new Set(sources.filter(s=>kinds.includes(s.kind)).map(s=>s.url))].join(" | ");
    const platforms=[...new Set(sources.map(s=>s.platform).filter(p=>p!=="unknown"))];
    lines.push([town,urls("official_site"),urls("agendas","minutes","meeting_portal"),urls("budget"),platforms.join(" | ")||"unknown",gaps.join("; ")].map(quote).join(","));
  }
  return lines.join("\n")+"\n";
}
async function run(){
  await mkdir(archive,{recursive:true});
  const towns=(await readFile("docs/redesign/inside-95-towns.csv","utf8")).trim().split(/\r?\n/).slice(1).map(line=>line.split(",")[0]);
  if(new Set(towns).size!==41 || towns.length!==41) throw Error("Check pilot CSV");
  let dir;
  if(process.argv.includes("--replay")) dir=await replay(JSON.parse(await readFile(archive+"/directory.json","utf8")));
  else if(process.argv.includes("--saved-directory")){
    const file="output/mma-directory.html";
    const bytes=await readFile(file);
    const checksum=hash(bytes);
    dir={url:directory,text:bytes.toString(),status:200,checksum,retrieved_at:(await stat(file)).mtime.toISOString()};
    await writeFile(archive+"/"+checksum,bytes);
    await writeFile(archive+"/directory.json",JSON.stringify(evidence(dir)));
  }else dir=await fetchPage(new URL(directory));
  const entries=links(dir);
  const snapshots=[];
  if(process.argv.includes("--replay")){
    for(const name of await readdir(archive)){
      if(!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const meta=JSON.parse(await readFile(archive+"/"+name,"utf8"));
      if(meta.status===200 && !meta.url.includes("robots.txt")) snapshots.push(meta);
    }
  }
  const rows=[];
  const queue=towns.slice();
  await Promise.all(Array.from({length:7},async()=>{
    while(queue.length){
      const town=queue.shift();
      const matches=[...new Set(entries.filter(x=>x.label.split(/&#8211;|–/)[0].trim()===town).map(x=>x.url))];
      if(process.argv.includes("--resume")){
        const cached=await readFile(archive+"/"+town+".json","utf8").then(JSON.parse).catch(()=>null);
        if(cached?.sources.length && !cached.gaps.some(g=>/robots.txt unavailable \(30/.test(g))){
          rows.push(cached);
          continue;
        }
      }
      // Prefer a .gov listing, retaining directory conflicts for moderator review.
      matches.sort((a,b)=>Number(new URL(b).hostname.endsWith(".gov"))-Number(new URL(a).hostname.endsWith(".gov")));
      let row;
      if(process.argv.includes("--replay")){
        row=JSON.parse(await readFile(archive+"/"+town+".json","utf8"));
        const home=row.sources[0]?.home;
        if(home){
          const sitemap=snapshots.find(p=>new URL(p.url).origin===new URL(home.url).origin && /sitemap/.test(p.url));
          const previous=row.gaps.filter(g=>g.includes(":"));
          row=await inspect(town,matches[0],dir,[home,...sitemap?[sitemap]:[]]);
          row.gaps=[...previous,...row.gaps.filter(g=>!g.includes(":"))];
        }else {row.sources=row.sources.slice(0,1); row.gaps=row.gaps.filter(g=>!g.includes("Conflicting"))}
      }else row=await inspect(town,matches[0],dir);
      for(const alt of matches.slice(1)){
        row.sources.push({kind:"official_site",body:"other",label:town,url:alt,platform:"unknown",source:evidence(dir)});
        row.gaps.push("Conflicting directory entries");
      }
      await writeFile(archive+"/"+town+".json",JSON.stringify(row,null,2));
      rows.push(row);
      console.log(town,row.sources.length,row.gaps.slice(0,2));
    }
  }));
  rows.sort((a,b)=>a.town.localeCompare(b.town));
  await writeFile("docs/redesign/pilot-sources.csv",reports(rows));
  await writeFile(archive+"/pending.json",JSON.stringify(rows));
  if(process.argv.includes("--stage")){
    const origin=new URL(stagingTarget(process.env.STAGING_SUPABASE_URL));
    if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin.origin) ||
        origin.hostname==="mtllkwmmuqmipavnxqpd.supabase.co" || !process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY)
      throw Error("Configure an isolated staging project");
    const key=process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY;
    const response=await fetch(origin.origin+"/rest/v1/rpc/stage_discovery",{
      method:"POST",redirect:"error",headers:{"Content-Type":"application/json",apikey:key,
        ...(key.startsWith("sb_secret_")?{}:{Authorization:"Bearer "+key})},body:JSON.stringify({batch:rows})
    });
    if(!response.ok) throw Error("Staging import failed: "+response.status);
    console.log("Staging auto-approved sources",await response.json());
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await run();
