import {Link,useParams} from "react-router-dom";
import {useRows} from "./useRows";
import {msg,t} from "./i18n";
import {GOVERNANCE_WEIGHTS} from "./governance-index-scoring";
type Score={name:string;status:string;score:number|null;overall:number|null;peer_rank:number|null;as_of:string;components:Record<string,number|null>};
const labels={followThrough:"Follow-through",timeliness:"Timeliness",transparency:"Transparency",fiscal:"Fiscal stewardship",responsiveness:"Responsiveness"};
export default function FollowThrough({town}:{town?:string}){
 const {id}=useParams();
 const rows=useRows<Score>("follow_through","municipality_id",town??id!);
 const s=rows?.rows.slice().sort((a,b)=>b.as_of.localeCompare(a.as_of))[0];
 const value=(x?:number|null)=>x==null?t("unrated"):x.toFixed(1)+" / 100";
 if(town)return <><Link to="/methodology">{t("index")} ↗</Link>{s?.overall!=null&&<strong className="overall">{value(s.overall)}</strong>}<h2><Link to={"/civic/index/"+town}>{t("follow")} →</Link></h2>{s?.score!=null&&<p>{value(s.score)}</p>}</>;
 return <section className="page narrow civic-record"><h1>{s?.name} {t("follow")}</h1>
 <strong>{value(s?.score)}</strong> · {msg(s?.status.replaceAll("_"," ")??"No reviewed score yet")}
 <p>{t("index")} · {value(s?.overall)}</p>
 {s?.peer_rank&&<p>{msg("Peer rank")} {s.peer_rank}</p>}
 {s&&<p>{s.as_of}</p>}
 {Object.entries(labels).map(([key,label])=><article key={key}><h2>{msg(label)} · {GOVERNANCE_WEIGHTS[key as keyof typeof labels]}%</h2>
 {s?.components[key]!=null&&<meter min={0} max={100} aria-label={msg(label)} value={s.components[key]!}/>} {value(s?.components[key])}</article>)}
 <Link to="/methodology">{msg("How scores work")}</Link></section>;
}