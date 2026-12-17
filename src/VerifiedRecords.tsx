import {useRows} from "./useRows";
import {msg,t} from "./i18n";

type RecordLink={url:string;kind:Parameters<typeof t>[0]};
type Meeting=RecordLink&{meeting_id:string;scheduled_at:string;board:string};
export function PublicMeetings({town}:{town:string}){
 const data=useRows<Meeting>("civic_public_meetings","municipality_id",town);
 const rows=data?.rows.slice().sort((a,b)=>b.scheduled_at.localeCompare(a.scheduled_at));
 const latest=rows?.find(r=>Date.parse(r.scheduled_at)<=Date.now())??rows?.at(-1);
 if(!latest)return null;
 return <article>
   <h2>{msg("Meeting records")}</h2>
   <p className="record-date">{latest.board} · {new Date(latest.scheduled_at).toLocaleDateString("en-US",{timeZone:"America/New_York"})}</p>
   {rows?.filter(r=>r.meeting_id===latest.meeting_id).map(r=><a href={r.url} key={r.kind}>{t(r.kind)} ↗</a>)}
 </article>
}
export function SourceLinks({town}:{town:string}){
 const data=useRows<RecordLink>("civic_source_links","municipality_id",town);
 if(!data?.rows.length)return null;
 return <section><h2>{msg("Town sources")}</h2><ul>
 {data.rows.map((r,i)=><li key={i}><a href={r.url}>{t(r.kind)} · {new URL(r.url).hostname} ↗</a></li>)}
 </ul></section>
}
