import {PublicMeetings,SourceLinks} from "./VerifiedRecords";
import {Frequency,LiveVotes,Visit,Year,Stalled} from "./ReturnVisits";
import {msg} from "./i18n";
import {Watch,Offers} from "./Watch";
import {Latest} from "./Publications";
import {Threads} from "./CivicRecord";
import Numbers from "./Numbers";
import Coverage from "./Coverage";
import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { supabase } from "./lib";
import { enabled, type Setting } from "./civic";
import { t } from "./i18n";
import { TownDemographics, useIndex } from "./Streets";
import { useRows } from "./useRows";
import { Icon } from "./icons";
import { dollars } from "./Numbers";
import "./civic-ui.css";
import "./town.css";

const NAV:[string,string,string][]=[["town","home",""],["threads","thread","/threads"],["report","plus","/report"],["numbers","chart","/numbers"],["you","user","/my-reports"]];
export function TownNav({slug}:{slug:string}) {
  const home = slug ? "/town-commons/"+slug : "/town-commons";
  const to=(key:string,path:string)=>key==="town"?home:key==="report"||key==="you"?path:slug?home+path:path;
  return <nav className="town-nav" aria-label={t("nav")}>
    {NAV.map(([key,icon,path])=><NavLink key={key} end={key==="town"} to={to(key,path)}><Icon name={icon} size={22}/><span>{t(key as "town")}</span></NavLink>)}
  </nav>;
}

const FORMS:Record<string,string>={mayor_council:"Mayor and City Council",manager_council:"Town Manager and Council",mayor_manager_council:"Mayor, Manager and Council",rep_town_meeting:"Select Board · Representative Town Meeting",open_town_meeting:"Select Board · Open Town Meeting"};
export const governmentLabel=(g?:string)=>g?FORMS[g]??g.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase()):"";

type Score={status:string;score:number|null;overall:number|null;as_of:string};
function IndexCard({id,slug}:{id:string;slug:string}){
  const rows=useRows<Score>("follow_through","municipality_id",id);
  const s=rows?.rows.slice().sort((a,b)=>b.as_of.localeCompare(a.as_of))[0];
  const {rows:index}=useIndex(slug);
  const streets=index?.find(r=>r.slug===slug);
  const pct=(n:number|null|undefined)=>n==null?0:Math.max(4,Math.min(100,n));
  return <Link className="cv-dark cv-stack cv-index" to={"/civic/index/"+id} style={{gap:12}}>
    <div className="cv-row"><span className="cv-xs cv-muted">{t("index")}</span>{s?.status&&<span className="cv-chip pv">{msg(s.status.replaceAll("_"," "))}</span>}</div>
    {s?.overall!=null?<span className="cv-num">{Math.round(s.overall)}</span>:<span className="cv-sm" style={{color:"#fff"}}>{msg("Not scored yet. A score shows once we have a year of records.")}</span>}
    <div className="cv-grid2" style={{gap:12}}>
      <div className="cv-stack" style={{gap:6}}><div className="cv-row cv-xs"><span className="cv-muted">{t("follow")}</span><b>{s?.score!=null?Math.round(s.score):"—"}</b></div><div className="cv-bar"><i style={{width:pct(s?.score)+"%"}}/></div></div>
      <div className="cv-stack" style={{gap:6}}><div className="cv-row cv-xs"><span className="cv-muted">{t("streets")}</span><b>{streets?.score!=null?streets.grade:"—"}</b></div><div className="cv-bar"><i style={{width:pct(streets?.score)+"%"}}/></div></div>
    </div>
    <span className="cv-xs cv-muted">{msg("How it's built")} →</span>
  </Link>;
}

type Finance={fiscal_year:number;scope:string;spending_dollars:number;source:{url:string}|null};
type Demo={vintage:number;population:number};
function HaveNow({id,slug}:{id:string;slug:string}){
  const fin=useRows<Finance>("municipal_public_works_finance","municipality_id",id,"fiscal_year,scope,spending_dollars,source:data_sources(url)");
  const demo=useRows<Demo>("municipal_demographics","municipality_id",id,"vintage,population");
  const rows=fin?.rows.filter(r=>r.scope==="MA DLS Schedule A · General Fund Public Works").sort((a,b)=>b.fiscal_year-a.fiscal_year)??[];
  const [a,b]=rows; const d=demo?.rows.slice().sort((x,y)=>y.vintage-x.vintage)[0];
  if(!a&&!d)return null;
  const change=a&&b&&b.spending_dollars>0?(100*(a.spending_dollars/b.spending_dollars-1)):null;
  return <><div className="cv-sech"><h2>{msg("What we have now")}</h2><Link to={"/town-commons/"+slug+"/numbers"}>{t("numbers")}</Link></div>
  <div className="cv-grid2">
    {a&&<Link className="cv-card cv-tile" to={"/town-commons/"+slug+"/numbers"}><span className="cv-xs cv-muted">{msg("Public works spending")}</span><span className="cv-num">{dollars(Math.round(a.spending_dollars/1e5)/10)}M</span>
      {change!=null&&<span className="cv-xs" style={{color:change>0?"#9a2f0c":"#14532d"}}>{change>0?"▲":"▼"} {Math.abs(change).toFixed(1)}% {msg("vs")} FY{b.fiscal_year}</span>}<span className="cv-xs cv-muted">MA DLS · FY{a.fiscal_year}</span></Link>}
    {d&&<Link className="cv-card cv-tile" to={"/town-commons/"+slug+"/numbers"}><span className="cv-xs cv-muted">{msg("Residents")}</span><span className="cv-num">{d.population.toLocaleString()}</span><span className="cv-xs cv-muted">{msg("Census ACS")} {d.vintage}</span></Link>}
  </div></>;
}

function Street({slug,count,fixed}:{slug:string;count:number|null;fixed:number}){
  return <><div className="cv-sech"><h2>{t("near")}</h2><Link to={"/town-commons/"+slug+"/streets"}>{msg("View Streets")} →</Link></div>
  <div className="cv-card cv-row street-call">
    {count?<div className="cv-row" style={{justifyContent:"flex-start",gap:20}}><div><div className="cv-num" style={{fontSize:22}}>{count-fixed}</div><div className="cv-xs cv-muted">{msg("open")}</div></div><div><div className="cv-num" style={{fontSize:22}}>{fixed}</div><div className="cv-xs cv-muted">{msg("fixed")}</div></div></div>
      :<span className="cv-sm">{count===0?msg("No street reports here yet. Be the first."):msg("Loading street reports…")}</span>}
    <Link className="cv-btn2" to="/report" style={{height:40,fontSize:14}}><Icon name="camera" size={18}/>{msg("Report")}</Link>
  </div></>;
}

export function TownShell({id,slug,name,view,count,fixed,government}:{fixed:number;government?:string;id:string;slug:string;name:string;view?:string;count:number|null}) {
  const [rows,set] = useState<Setting[]>([]);
  useEffect(()=>{
    const request = new AbortController();
    void supabase.from("civic_effective_flags").select("*").or("municipality_id.is.null,municipality_id.eq."+id)
      .abortSignal(request.signal).then(({data})=>{if (!request.signal.aborted) set(data ?? [])});
    return ()=>request.abort();
  },[id]);
  const active = enabled(rows,id,"civic_enabled");
  const home = "/town-commons/"+slug;
  const empty = <div className="cv-collect"><span style={{color:"#254fff"}}><Icon name="doc" size={26}/></span><h2>{msg("We're still collecting meeting records for")} {name}.</h2>
    <p className="cv-sm" style={{color:"#3d4655"}}>{msg("Recaps, threads and the Follow-through score show up once we have a year of records. Follow")} {name} {msg("and we'll email you when they start.")}</p>
    <div className="cv-follow-btn"><Watch target={id} kind="town"/></div></div>;
  if(view==="stalled")return <div className="cv cv-page">{active?<Stalled town={id} name={name}/>:<><h1>{msg("Stalled in")} {name}</h1>{empty}</>}</div>;
  if(view==="year")return <div className="cv cv-page">{active&&enabled(rows,id,"year_enabled")?<Year town={id} name={name}/>:<><h1>{name}</h1>{empty}</>}</div>;
  if(view==="threads") return <div className="cv cv-page cv-threads"><h1>{name} · {t("threads")}</h1>
    <p className="cv-muted">{msg("Everything")} {name} {msg("has promised, proposed or started, and where it stands.")}</p>
    <div className="cv-filters"><Link className="on" to={home+"/threads"}>{msg("All")}</Link><Link to={home+"/stalled"}>{msg("Stalled items")}</Link></div>
    {active?<Threads town={id}/>:empty}</div>;
  if(view==="numbers") return <div className="cv cv-page"><h1>{name} · {t("numbers")}</h1><p className="cv-muted">{msg("Town money, from state records.")}</p>
    <Numbers id={id}/><SourceLinks town={id}/><TownDemographics id={id} reportCount={count}/></div>;
  return <div className="cv cv-town town-intro">
    <div className="cv-town-head"><div className="cv-stack" style={{gap:4}}><h1>{name}</h1>{government&&<p className="cv-sm cv-muted">{governmentLabel(government)}</p>}{active&&<Coverage town={id}/>}</div>
      <div className="cv-follow-btn"><Watch target={id} kind="town"/></div></div>
    <div className="cv-town-grid">
      <div className="cv-town-main">
        {active&&<><Visit town={id}/><LiveVotes town={id}/></>}
        {!active&&empty}
        <div className="cv-town-pair">
          <IndexCard id={id} slug={slug}/>
          {active?<div className="cv-card cv-stack town-panels"><Latest town={id} recaps={enabled(rows,id,"recaps_enabled")}/></div>:null}
        </div>
        {active&&<><div className="cv-sech"><h2>{msg("Threads to watch")}</h2><Link to={home+"/threads"}>{msg("All threads")}</Link></div>
          <div className="cv-card cv-threads cv-list" style={{padding:"2px 16px"}}><Threads town={id} compact/></div>
          {enabled(rows,id,"year_enabled")&&<Link to={home+"/year"}>{msg("Year in review")} →</Link>}</>}
        {!active&&<HaveNow id={id} slug={slug}/>}
      </div>
      <aside className="cv-town-side">
        {active&&<div className="cv-card town-panels cv-meetings"><PublicMeetings town={id}/></div>}
        <div className="town-panels"><Numbers compact id={id}/></div>
        <Street slug={slug} count={count} fixed={fixed}/>
        <Offers town={id} plus={enabled(rows,id,"plus_enabled")} pro={enabled(rows,id,"pro_enabled")}/>
      </aside>
    </div>
  </div>;
}

export function CivicAlerts({uid}:{uid:string}) {
  const [value,set] = useState<boolean>();
  const [error,fail] = useState(false);
  const [busy,wait] = useState(false);
  useEffect(()=>{void supabase.from("member_community_preferences").select("civic_alerts")
    .eq("user_id",uid).maybeSingle().then(({data,error})=>{if(error) fail(true); else set(data?.civic_alerts ?? false)})},[uid]);
  return <><label><input type="checkbox" disabled={busy || value===undefined} checked={!!value}
    onChange={async e=>{
      const next = e.currentTarget.checked;
      wait(true);
      const {error} = await supabase.rpc("set_civic_alerts",{opt_in:next});
      fail(!!error);
      if(!error) set(next);
      wait(false);
    }}/> {t("alerts")}</label>{value&&<Frequency uid={uid}/>}{error && <p role="alert">{t(value===undefined?"unavailable":"error")}</p>}</>;
}
