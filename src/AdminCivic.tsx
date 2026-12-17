import {AdminMeetings} from "./AdminMeetings";
import {useEffect,useState} from "react";
import {adminSupabase as db} from "./admin-auth";
import {flags,type Setting} from "./civic";
import {msg,t} from "./i18n";

export default function AdminCivic(){
  const [towns,setTowns]=useState<{id:string;name:string;state_code:string}[]>([]);
  const [town,select]=useState("");
  const [rows,setRows]=useState<Setting[]>([]);
  const [status,setStatus]=useState(t("loading"));
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    void db.from("municipalities").select("id,name,state_code").order("name")
      .then(({data})=>setTowns(data??[]));
  },[]);
  useEffect(()=>{
    const request=new AbortController();
    setBusy(true);
    const q=db.from("civic_effective_flags").select("*");
    void (town?q.eq("municipality_id",town):q.is("municipality_id",null))
      .abortSignal(request.signal).then(({data,error})=>{
        if(request.signal.aborted) return;
        setRows(data??[]); setStatus(error?t("unavailable"):""); setBusy(!!error);
      });
    return ()=>request.abort();
  },[town]);
  async function save(flag:Setting["flag"],value:string){
    setBusy(true);
    const enabled=value===""?null:value==="true";
    const {error}=await db.functions.invoke("common-api",{body:{action:"change-civic-flag",town:town||null,flag,enabled}});
    if(!error) setRows([...rows.filter(r=>r.flag!==flag),...enabled===null?[]:[{flag,enabled,municipality_id:town||null}]]);
    setStatus(t(error?"error":"saved")); setBusy(false);
  }
  return <section className="page narrow"><h1>{t("settings")}</h1>
    <label>{t("town")}<select disabled={busy && status!==t("unavailable")} value={town} onChange={e=>select(e.target.value)}>
      <option value="">{t("all")}</option>
      {towns.map(r=><option key={r.id} value={r.id}>{r.name}, {r.state_code}</option>)}
    </select></label>
    {flags.map(flag=><label key={flag}>{t(flag)}{rows.some(r=>r.flag===flag&&r.automatic)&&msg(" · Enabled automatically")}
      <select disabled={busy} value={rows.find(r=>r.flag===flag&&!r.automatic)?.enabled.toString()??""} onChange={e=>void save(flag,e.target.value)}>
        <option value="">{t("inherit")}</option><option value="true">{t("on")}</option><option value="false">{t("off")}</option>
      </select></label>)}
    <p role="status">{status}</p>{town&&<AdminMeetings key={town} town={town}/>}
  </section>;
}
