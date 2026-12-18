import {boston} from "./adapters.mjs";
// Cross-check the PDF heading against the listing, never only its URL.
const boards={
 select_board:/\b(?:select\s*board|board of selectmen)\b/i,
 city_council:/\b(?:city|town) council\b/i,
 planning_board:/\bplanning board\b/i,
 finance_committee:/\b(?:finance|appropriation) committee\b/i,
 school_committee:/\bschool committee\b/i,
 town_meeting:/\btown meeting\b/i
};
// "Held in the Select Board meeting room" names a place, not the body that is meeting.
export const withoutRooms=t=>t.replace(/\b(?:select\s*board|board of selectmen|selectmen'?s?|city council|town council|school committee|planning board)(?:'s)?\s+(?:meeting\s+)?(?:room|chambers?|hearing room|conference room)\b/gi," ");
// Only the title, the text before the meeting date, says which board is meeting. Agenda items can mention other boards.
export function titleOf(t){
 const at=t.search(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{4}-\d\d-\d\d\b/i);
 return t.slice(0,at<0?400:Math.min(at,600));
}
export function verified({type,scheduled_at},kind,info){
 const heading=withoutRooms(info?.text_extracted?.slice(0,2).join(" ").replace(/\s+/g," ").slice(0,1800)??"")||undefined;
 if(info?.needs_ocr||!heading||!boards[type]?.test(titleOf(heading))||!["agenda","minutes"].includes(kind))return false;
 const [m,d,y]=new Date(scheduled_at).toLocaleDateString("en-US",{timeZone:"America/New_York"}).split("/");
 const month=new Date(Date.UTC(+y,+m-1,+d)).toLocaleString("en-US",{month:"long",timeZone:"UTC"});
 const date=new RegExp("\\b(?:"+month.slice(0,3)+"(?:"+month.slice(3)+")?\\.? 0?"+d+"(?:st|nd|rd|th)?,? "+y+"|0?"+m+"[./-]0?"+d+"[./-]"+y+"|"+y+"-0?"+m+"-0?"+d+")\\b","i");
 const label=heading.match(/\b(agenda|minutes)\b/i)?.[1]?.toLowerCase();
 return label===kind&&date.test(heading);
}
export function productionTarget(env){
 if(env.GITHUB_ACTIONS!=="true"||env.GITHUB_REPOSITORY!=="jrschwab15-netizen/common"||
 env.GITHUB_REF!=="refs/heads/main"||!["schedule","workflow_dispatch"].includes(env.GITHUB_EVENT_NAME)||
 !env.SUPABASE_SERVICE_ROLE_KEY||env.SUPABASE_URL!=="https://mtllkwmmuqmipavnxqpd.supabase.co")throw Error("Invalid production collector context");
 return env.SUPABASE_URL;
}
export const meetingFeed=kind=>["agendas","minutes","meeting_portal"].includes(kind);
export function outcome(error){
 if(/robots|challenge|Invalid URL|Nonpublic|cross-domain/i.test(error.message))return "blocked";
 if(/No supported|Unsupported|Pagination limit/.test(error.message))return "needs_adapter";
 return "retry";
}

// CivicPlus often omits the start time from its table. Never substitute midnight.
export function fromCover(url,info,asOf=new Date()){
 const parts=new URL(url).pathname.match(/\/ViewFile\/(Agenda|Minutes)\/_(\d{2})(\d{2})(\d{4})-\d+/i);
 if(!parts)return null;
 const [,label,mm,dd,yyyy]=parts;
 const kind=label.toLowerCase();
 const header=withoutRooms(info.text_extracted?.[0]?.replace(/\s+/g," ").slice(0,1000)??"");
 const time=header.match(/\b(1[0-2]|0?[1-9]):([0-5]\d)\s*([ap])\.?m\.?/i);
 if(!time||/cancelled|canceled|public safety|fire department/i.test(header))return null;
 const types=Object.keys(boards).filter(t=>boards[t].test(titleOf(header)));
 if(types.length!==1)return null;
 const hour=Number(time[1])%12+(time[3].toLowerCase()==="p"?12:0);
 const when=new Date(Number(yyyy),Number(mm)-1,Number(dd),hour,Number(time[2]));
 const cutoff=new Date(asOf);cutoff.setUTCMonth(cutoff.getUTCMonth()-24);
 if(when.getDate()!==Number(dd)||when.getMonth()+1!==Number(mm)||when<cutoff||when>new Date(+asOf+90*86400000))return null;
 const row={type:types[0],scheduled_at:when.toISOString(),status:when>asOf?"scheduled":"unknown",video_url:null,docs:[{kind,url}]};
 return verified(row,kind,info)?row:null;
}

// Agenda Center listing plus the agenda's own cover: board from the listing, start time from the cover, right after the meeting date.
export function fromListing(item,info,asOf=new Date()){
 const header=withoutRooms(info?.text_extracted?.slice(0,2).join(" ").replace(/\s+/g," ").slice(0,1500)??"")
  .replace(/\b(?:posted|revised|amended|updated|modified)\b[^.]{0,40}?\d{1,2}:\d\d\s*[ap]\.?\s?m\b\.?/gi," ");
 if(info?.needs_ocr||!header)return null;
 const [y,m,d]=item.date.split("-").map(Number);
 const month=new Date(Date.UTC(y,m-1,d)).toLocaleString("en-US",{month:"long",timeZone:"UTC"});
 const at=header.search(new RegExp("\\b(?:"+month.slice(0,3)+"(?:"+month.slice(3)+")?\\.? 0?"+d+"(?:st|nd|rd|th)?,? "+y+"|0?"+m+"[./-]0?"+d+"[./-]"+y+")\\b","i"));
 if(at<0||/cancell?ed|postponed/i.test(header.slice(0,at+200)))return null;
 const time=header.slice(at,at+200).match(/\b(1[0-2]|0?[1-9]):([0-5]\d)\s*([ap])\.?\s?m\b\.?/i);
 if(!time)return null;
 const hour=Number(time[1])%12+(time[3].toLowerCase()==="p"?12:0);
 const scheduled_at=boston(`${item.date}T${String(hour).padStart(2,"0")}:${time[2]}`);
 const docs=[{kind:"agenda",url:item.agenda}];
 if(item.minutes)docs.push({kind:"minutes",url:item.minutes});
 return {type:item.type,scheduled_at,status:new Date(scheduled_at)>asOf?"scheduled":"unknown",video_url:null,docs};
}
