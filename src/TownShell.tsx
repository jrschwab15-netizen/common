import {Frequency,LiveVotes,Visit,Year,Stalled} from "./ReturnVisits";
import {msg} from "./i18n";
import {Watch,Offers} from "./Watch";
import {Latest} from "./Publications";
import FollowThrough from "./FollowThrough";
import {Threads} from "./CivicRecord";
import Numbers from "./Numbers";
import Coverage from "./Coverage";
import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { supabase } from "./lib";
import { enabled, type Setting } from "./civic";
import { t } from "./i18n";
import { TownIndexStatus, TownDemographics } from "./Streets";
import "./town.css";

export function TownNav({slug}:{slug:string}) {
  const home = slug ? "/town-commons/"+slug : "/town-commons";
  return <nav className="town-nav" aria-label={t("nav")}>
    <NavLink end to={home}>{t("town")}</NavLink>
    <NavLink to={slug ? home+"/threads" : "/threads"}>{t("threads")}</NavLink>
    <NavLink to="/report">{t("report")}</NavLink>
    <NavLink to={slug ? home+"/numbers" : "/numbers"}>{t("numbers")}</NavLink>
    <NavLink to="/my-reports">{t("you")}</NavLink>
  </nav>;
}

export function TownShell({id,slug,name,view,count,fixed,government}:{fixed:number;government?:string;id:string;slug:string;name:string;view?:string;count:number|null}) {
  const [rows,set] = useState<Setting[]>([]);
  useEffect(()=>{
    const request = new AbortController();
    void supabase.from("civic_flags").select("*").or("municipality_id.is.null,municipality_id.eq."+id)
      .abortSignal(request.signal).then(({data})=>{if (!request.signal.aborted) set(data ?? [])});
    return ()=>request.abort();
  },[id]);
  const active = enabled(rows,id,"civic_enabled");
  const home = "/town-commons/"+slug;
  const threads = active ? <Threads town={id} compact={!view}/> : <p>{t("future")}</p>;
  if(view==="stalled")return active?<Stalled town={id} name={name}/>:<p>{t("future")}</p>;
  if(view==="year")return active&&enabled(rows,id,"year_enabled")?<Year town={id} name={name}/>:<p>{t("future")}</p>;
  if(view==="threads") return <><h1>{name} · {t("threads")}</h1><Link to={home+"/stalled"}>{msg("Stalled items")} →</Link>{threads}</>;
  if(view==="numbers") return <><h1>{name} · {t("numbers")}</h1>
    <Numbers id={id}/><TownDemographics id={id} reportCount={count}/></>;
  return <div className="town-intro">
    <h1>{name}</h1>{active&&<><Visit town={id}/><LiveVotes town={id}/>{enabled(rows,id,"year_enabled")&&<Link to={home+"/year"}>{msg("Year in review")} →</Link>}</>}{government&&<p className="form-name">{msg(government.replaceAll("_"," ").replace("rep ","representative "))}</p>}{active?<Coverage town={id}/>:<p>{msg("We’re still collecting meeting records for")} {name}. {msg("Follow this town for updates.")}</p>}<Watch target={id} kind="town"/><Offers town={id} plus={enabled(rows,id,"plus_enabled")} pro={enabled(rows,id,"pro_enabled")}/>
    <div className="town-panels">
      <section><Link to="/methodology">{t("index")} ↗</Link>
        <h2>{t("streets")}</h2><TownIndexStatus slug={slug} compact/>
        <FollowThrough town={id}/></section>
      {active&&<section><h2>{t("last")}</h2><Latest town={id} recaps={active && enabled(rows,id,"recaps_enabled")}/>
        <Link to={home+"/threads"}>{t("threads")} →</Link>{threads}
        <Link to={home+"/numbers"}>{t("more")} →</Link></section>}
    </div>
    <Numbers compact id={id}/><Link to={home+"/numbers"}>{t("numbers")} →</Link><section className="street-call"><div><h2>{t("near")}</h2>{count!==null&&<p>{count-fixed} {msg("open")} · {fixed} {msg("fixed")}</p>}</div><Link to={home+"/streets"}>{msg("View Streets")} →</Link></section>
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
