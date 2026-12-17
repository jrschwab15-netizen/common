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

export function TownShell({id,slug,name,view,count}:{id:string;slug:string;name:string;view?:string;count:number|null}) {
  const [rows,set] = useState<Setting[]>([]);
  useEffect(()=>{
    const request = new AbortController();
    void supabase.from("civic_flags").select("*").or("municipality_id.is.null,municipality_id.eq."+id)
      .abortSignal(request.signal).then(({data})=>{if (!request.signal.aborted) set(data ?? [])});
    return ()=>request.abort();
  },[id]);
  const active = enabled(rows,id,"civic_enabled");
  const home = "/town-commons/"+slug;
  const threads = active ? <Threads town={id}/> : <p>{t("future")}</p>;
  if(view==="threads") return <><h1>{name} · {t("threads")}</h1>{threads}</>;
  if(view==="numbers") return <><h1>{name} · {t("numbers")}</h1>
    <Numbers id={id}/><TownDemographics id={id} reportCount={count}/><TownIndexStatus slug={slug}/></>;
  return <div className="town-intro">
    <h1>{name}</h1><Coverage town={id}/><Watch target={id} kind="town"/><Offers town={id} plus={enabled(rows,id,"plus_enabled")} pro={enabled(rows,id,"pro_enabled")}/>
    <div className="town-panels">
      <section><Link to="/methodology">{t("index")} ↗</Link>
        <h2>{t("streets")}</h2><TownIndexStatus slug={slug} compact/>
        <FollowThrough town={id}/></section>
      <section><h2>{t("last")}</h2><Latest town={id} recaps={active && enabled(rows,id,"recaps_enabled")}/>
        <Link to={home+"/threads"}>{t("threads")} →</Link>{threads}
        <Link to={home+"/numbers"}>{t("more")} →</Link></section>
    </div>
    <Numbers compact id={id}/><h2>{t("near")}</h2>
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
    }}/> {t("alerts")}</label>{error && <p role="alert">{t(value===undefined?"unavailable":"error")}</p>}</>;
}
