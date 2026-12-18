import {links} from "../discover-municipal-sources.mjs";
const bodies={select_board:/select\s*(board|men)/i,city_council:/city council|town council/i,
  town_meeting:/town meeting/i,planning_board:/planning board/i,finance_committee:/finance committee|appropriation committee/i,school_committee:/school committee/i};
export const adapters={
  civicplus_agendacenter:/AgendaCenter|ViewFile|<tr/i, unknown:/<tr|<article|<li/i,
  civicclerk:/civicclerk|eventDate/i, primegov:/primegov|meetingDate/i,
  legistar:/legistar|EventDate|View\.ashx/i, granicus:/granicus|MediaPlayer/i,
  boarddocs:/boarddocs|meetingDate/i,escribe:/escribemeetings|Meeting.aspx/i,
  novus:/novusagenda|MeetingView/i,laserfiche_weblink:/weblink|docview/i,
  municode_meetings:/municode|meeting-date/i,ecode360:/ecode360|publicdocuments/i,custom:/./
};
// Follow an OData API's own next-page link, only on the same host.
export function nextPages(page){
  if(!/^\s*\{/.test(page.text))return [];
  let next;
  try{next=JSON.parse(page.text)["@odata.nextLink"]}catch{return []}
  if(typeof next!=="string")return [];
  const url=new URL(next,page.url);
  return url.protocol==="https:"&&url.origin===new URL(page.url).origin?[url.href]:[];
}
// CivicPlus Agenda Center: the committee heading says which board is meeting and the row id carries the meeting date.
// Times are never taken from the listing; the runner reads them from the agenda cover.
const listingBodies=[[/^select\s*board$/i,"select_board"],[/^board of selectmen$/i,"select_board"],[/^planning board$/i,"planning_board"],
  [/^(?:appropriation|finance) committee$/i,"finance_committee"],[/^school committee$/i,"school_committee"],[/^(?:annual |special )?town meeting$/i,"town_meeting"],[/^(?:city|town) council$/i,"city_council"]];
export function agendaCenterListings(page,asOf){
  const out=[],seen=new Set(),min=new Date(asOf),max=new Date(+asOf+90*864e5);
  min.setUTCMonth(min.getUTCMonth()-24);
  const abs=u=>new URL(u.replace(/&amp;/g,"&"),page.url).href;
  for(const part of page.text.split(/(?=<div\b[^>]*\bid="cat\d+")/i).slice(1)){
    const name=(part.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1]??"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").replace(/\s*\([^)]*\)\s*$/,"").trim();
    const type=listingBodies.find(([re])=>re.test(name))?.[1];
    if(!type)continue;
    for(const [,row] of part.matchAll(/<tr\b[^>]*catAgendaRow[^>]*>([\s\S]*?)<\/tr>/gi)){
      const id=row.match(/\bid="_(\d{2})(\d{2})(\d{4})-\d+"/);
      const agenda=row.match(/href="([^"]*\/ViewFile\/Agenda\/_\d{8}-\d+[^"]*)"/i)?.[1];
      if(!id||!agenda)continue;
      const date=`${id[3]}-${id[1]}-${id[2]}`,day=new Date(date+"T12:00:00Z");
      // The first row for a date is the newest posting, so a revised agenda wins over the original.
      if(!Number.isFinite(+day)||day<min||day>max||seen.has(type+date))continue;
      seen.add(type+date);
      const minutes=row.match(/href="([^"]*\/ViewFile\/Minutes\/_\d{8}-\d+[^"]*)"/i)?.[1];
      out.push({type,date,agenda:abs(agenda),minutes:minutes?abs(minutes):null});
    }
  }
  return out;
}
// Read a wall-clock time as Boston local time, whatever zone this process runs in.
export function boston(wall){
  const m=wall?.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/);
  if(!m)return undefined;
  const guess=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).formatToParts(guess).map(x=>[x.type,x.value]));
  const shown=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);
  return new Date(guess+(guess-shown)).toISOString();
}
// Runner sets TZ=America/New_York. Reject date-only records rather than invent a time.
export function parse(page,platform,asOf){
  const cutoff=new Date(asOf); cutoff.setUTCMonth(cutoff.getUTCMonth()-24);
  const rows=[];
  function add(label,when,files,status=""){
    const type=Object.keys(bodies).find(k=>bodies[k].test(label));
    if(!type || /fire department|public safety/i.test(label) || !when || !/\d:\d\d/.test(when)) return;
    const time=new Date(when);
    if(!Number.isFinite(+time) || time<cutoff) return;
    const docs=[];
    let video_url=null;
    for(const f of files){
      if(!f.url)continue;
      const url=new URL(f.url,page.url);
      if(url.protocol!=="https:" || url.username || url.password)continue;
      const desc=f.label+" "+f.url;
      if(/video|webcast|player/i.test(desc)){video_url=url.href;continue}
      if(url.origin!==new URL(page.url).origin)continue;
      const kind=/minutes/i.test(desc)?"minutes":/agenda|packet/i.test(desc)?"agenda":null;
      if(kind)docs.push({kind,url:url.href});
    }
    rows.push({type,scheduled_at:time.toISOString(),video_url,docs,status:/cancel/i.test(status)?"cancelled":/held|completed/i.test(status)?"held":time>asOf?"scheduled":"unknown"});
  }
  if(!Object.hasOwn(adapters,platform))throw Error("Unsupported platform");
  if(/^\s*[\[{]/.test(page.text)){
    const data=JSON.parse(page.text);
    for(const r of data.events??data.meetings??data.value??data){
      if(Array.isArray(r.publishedFiles)){
        // CivicClerk stores the local wall-clock time with a trailing Z. Drop it so the runner's America/New_York clock reads 7:00 PM as 7:00 PM.
        const api=new URL("/v1/",page.url);
        const files=r.publishedFiles.filter(f=>/^(agenda|minutes)$/i.test(f.type)&&Number.isInteger(f.fileId))
          .map(f=>({label:f.type,url:new URL("Meetings/GetMeetingFileStream(fileId="+f.fileId+",plainText=false)",api).href}));
        add((r.eventName??"")+" "+(r.categoryName??""),boston((r.startDateTime??r.eventDate)?.replace(/(?:\.\d+)?Z$/,"")),files,r.isDeleted?"cancelled":"");
        continue;
      }
      const day=r.EventDate?.split("T")[0];
      add(r.EventBodyName??r.bodyName??r.eventName??r.title,r.EventTime?day+" "+r.EventTime:r.eventDate??r.meetingDate??r.startDateTime??r.start,
        [{label:"agenda",url:r.EventAgendaFile??r.agendaUrl},{label:"minutes",url:r.EventMinutesFile??r.minutesUrl},{label:"video",url:r.EventVideoPath??r.videoUrl}],r.EventAgendaStatusName??r.status);
    }
  }else{
    if(platform==="civicplus_agendacenter"&&/catAgendaRow/.test(page.text))return rows;
    const html=page.text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
    for(const m of html.matchAll(/<(tr|article|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
      // CivicPlus rows show "Posted Aug 18, 2026 4:59 PM" beside a date-only meeting. Never read a posting stamp as the meeting time.
      const text=m[2].replace(/<[^>]*>|&nbsp;/gi," ").replace(/\s+/g," ").replace(/\b(?:posted|amended|modified|updated|revised)\s+(?:[A-Z][a-z]+\.? \d{1,2},? \d{4}|\d{1,2}\/\d{1,2}\/\d{4})\s+(?:at )?\d{1,2}:\d\d(?:\s*[ap]\.?m\.?)?/gi," ");
      const date=m[0].match(/datetime=["']([^"']+)/i)?.[1]??text.match(/(?:\d{1,2}\/\d{1,2}\/\d{4}|[A-Z][a-z]+ \d{1,2},? \d{4})\s+(?:at )?\d{1,2}:\d\d(?:\s*[ap]m)?/i)?.[0]?.replace(" at "," ");
      const files=links({...page,text:m[2]});
      const area=html.slice(Math.max(0,m.index-15000),m.index);
      const group=[...area.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/gi)].at(-1)?.[1].replace(/<[^>]*>/g," ")??"";
      if(platform==="unknown"||platform==="custom"||adapters[platform].test(page.text))add(text+" "+group,date,files,text);
    }
  }
  return rows;
}
