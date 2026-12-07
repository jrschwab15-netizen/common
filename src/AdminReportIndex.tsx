import {useEffect,useState} from "react";
import {adminSupabase} from "./admin-auth";

type IndexStatus={as_of:string|null;last_daily:string|null;retry_pending:boolean;graded:number;cohorts_without_score:number;events:Record<string,number>|null};

export default function AdminReportIndex() {
  const [status,setStatus]=useState<IndexStatus>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  async function load(refresh:boolean) {
    setBusy(true);
    setError("");
    const {data,error}=await adminSupabase.rpc("index_admin_status",{p_refresh:refresh});
    if(error)setError("Index status is unavailable. Check your moderator access and try again.");
    else setStatus(data);
    setBusy(false);
  }

  useEffect(()=>{void load(false);},[]);

  return <section className="page">
    <h1>Common Index operations</h1>
    <button type="button" disabled={busy} onClick={()=>void load(true)}>Recalculate now</button>
    {busy&&<p role="status">Loading Index status…</p>}
    {error&&<p role="alert">{error}</p>}
    {status&&<>
      <dl>
        <dt>Latest saved calculation</dt><dd>{status.as_of ? new Date(status.as_of).toLocaleString() : "No saved calculation"}</dd>
        <dt>Last successful daily run</dt><dd>{status.last_daily ? new Date(status.last_daily).toLocaleString() : "Unavailable"}</dd>
        <dt>Retry queue</dt><dd>{status.retry_pending ? "Recalculation pending" : "Clear"}</dd>
        <dt>Graded municipalities</dt><dd>{status.graded}</dd>
        <dt>Report cohorts missing a score</dt><dd>{status.cohorts_without_score}</dd>
      </dl>
      <h2>Events in the last 30 days</h2>
      {status.events ? <dl>{Object.entries(status.events).map(([name,count])=>
        <div key={name}><dt>{name.replaceAll("_"," ")}</dt><dd>{count}</dd></div>)}</dl> : <p>No recent events.</p>}
    </>}
  </section>;
}
