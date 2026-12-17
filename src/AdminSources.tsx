import {useEffect,useState} from "react";
import {adminSupabase} from "./admin-auth";
import {t} from "./i18n";

type Source = {
  id:string; url:string; kind:Parameters<typeof t>[0]; body:Parameters<typeof t>[0];
  municipalities:{name:string}; platform:string; label:string|null; last_http_status:number|null;
};
export default function AdminSources(){
  const [rows,set]=useState<Source[]>();
  const [town,select]=useState("");
  const [busy,wait]=useState(false);
  const [error,fail]=useState(false);
  useEffect(()=>{
    let active=true;
    void adminSupabase.functions.invoke<{sources:Source[]}>("common-api",{body:{action:"pending-sources"}})
      .then(({data,error})=>{if(active){fail(!!error);set(data?.sources??[])}});
    return ()=>{active=false};
  },[]);
  const towns=[...new Set(rows?.map(r=>r.municipalities.name))].sort();
  const filtered=rows?.filter(r=>!town || r.municipalities.name===town);
  async function decide(id:string,status:string,reason:string){
    wait(true);
    const {error}=await adminSupabase.functions.invoke("common-api",{body:{action:"review-source",id,status,reason}});
    fail(!!error);
    if(!error) set(old=>old?.filter(r=>r.id!==id));
    wait(false);
  }
  return <section className="page narrow"><h1>{t("sources")}</h1><p>{t("review")}</p>
    {error && <p role="alert">{t("error")}</p>}
    <label>{t("town")}<select value={town} onChange={e=>select(e.target.value)}>
      <option value="">{t("all")}</option>
      {[...new Set([...towns,...town?[town]:[]])].map(name=><option key={name}>{name}</option>)}
    </select></label>
    {!rows && <p role="status">{t("loading")}</p>}
    {!error && filtered?.length===0 && <p>{t("none")}</p>}
    {filtered?.map(r=><form key={r.id} className="city-coverage-details" onSubmit={e=>{
      e.preventDefault();
      const button=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
      if(button) void decide(r.id,button.value,String(new FormData(e.currentTarget).get("reason")));
    }}>
      <h2>{r.municipalities.name} · {t(r.kind)}</h2>
      <p>{t(r.body)} · {r.platform} · {t(r.last_http_status===200?"checked":"notChecked")}</p>
      <p>{r.label}</p>
      <a style={{overflowWrap:"anywhere"}} target="_blank" rel="noopener noreferrer" href={r.url}>{r.url} ↗</a>
      <label>{t("reason")}<input required name="reason" minLength={3} maxLength={500}/></label>
      <div className="filters">
        <button disabled={busy} value="approved">{t("approve")}</button>
        <button disabled={busy} value="rejected" className="secondary">{t("reject")}</button>
      </div>
    </form>)}
  </section>;
}
