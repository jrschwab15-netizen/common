import {useEffect,useState,type FormEvent} from "react";
import {adminSupabase} from "./admin-auth";
import {reportType} from "../supabase/functions/_shared/report-taxonomy";

type PendingReport={id:string;category:string;place_label:string;note:string;requested_public_details:boolean;details_only:boolean};

export default function PendingReportReview() {
  const [reports,setReports]=useState<PendingReport[]>();
  const [photo,setPhoto]=useState<{id:string;url:string}>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const request=new AbortController();
    void adminSupabase.rpc("pending_report_review_queue").abortSignal(request.signal).then(({data,error})=>{
      if(request.signal.aborted)return;
      if(error)setMessage("Could not load the intake queue.");
      else setReports(data);
    });
    return ()=>request.abort();
  },[]);

  async function request<T>(action:string,details:Record<string,unknown>):Promise<T> {
    const {data,error}=await adminSupabase.functions.invoke<T>("common-api",{body:{action,...details}});
    if(error||!data)throw new Error("The request failed. Check your moderator session and review details.");
    return data;
  }

  async function showPhoto(id:string) {
    try {
      const {url}=await request<{url:string}>("pending-photo",{id});
      setPhoto({id,url});
    } catch(error) { setMessage((error as Error).message); }
  }

  async function decide(event:FormEvent<HTMLFormElement>,report:PendingReport) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const publish=form.get("decision")==="publish";
      await request("pending-decision",{id:report.id,publish,reason:form.get("reason"),source:form.get("source"),
        share_details:form.has("share")});
      setReports(rows=>rows?.filter(row=>row.id!==report.id));
      setPhoto(undefined);
      setMessage(report.details_only ? "Photo and description review saved." : publish?"Report published.":"Report rejected.");
    } catch(error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  async function reviewDuplicate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const {error}=await adminSupabase.rpc("review_issue_duplicate",{
        p_duplicate:form.get("duplicate"),p_canonical:form.get("canonical")||null,p_reason:form.get("reason"),
      });
      setMessage(error ? "Could not record the duplicate decision. Check the public issue IDs and the review reason." : "Duplicate review recorded.");
    } finally { setBusy(false); }
  }

  return <section className="page" aria-labelledby="intake-review-title">
    <h1 id="intake-review-title">Private intake review</h1>
    <p>Confirm the responsible public authority and review the private photo and description before publishing.</p>
    {message&&<p role="status">{message}</p>}
    <details>
      <summary>Merge or restore duplicate issues</summary>
      <form onSubmit={event=>void reviewDuplicate(event)}>
        <label>Duplicate public issue ID <input name="duplicate" required /></label>
        <label>Canonical public issue ID (leave blank to restore the duplicate) <input name="canonical" /></label>
        <label>Review reason <textarea name="reason" required maxLength={500} /></label>
        <button disabled={busy}>Record duplicate decision</button>
      </form>
    </details>
    {reports?.length===0&&<p>No reports are waiting for intake review.</p>}
    {reports?.map(report=><article key={report.id} className="notice">
      <h2>{reportType(report.category).label}</h2>
      <p>{report.place_label}</p>
      {report.note&&<p>{report.note}</p>}
      <button type="button" onClick={()=>void showPhoto(report.id)}>Review private photo</button>
      {photo?.id===report.id&&<img src={photo.url} alt="Private report photo" width={320} referrerPolicy="no-referrer" />}
      <form onSubmit={event=>void decide(event,report)}>
        <label>Decision <select name="decision"><option value="publish">{report.details_only?"Publish reviewed details":"Publish verified issue"}</option>
          <option value="reject">{report.details_only?"Withhold details":"Reject report"}</option></select></label>
        {!report.details_only&&<label>Official responsibility source <input type="url" name="source" maxLength={1000} /></label>}
        <label>Review reason <textarea name="reason" required maxLength={500} /></label>
        {report.requested_public_details&&<label><input type="checkbox" name="share" /> Include reviewed photo and description</label>}
        <button disabled={busy}>Record review</button>
      </form>
    </article>)}
  </section>;
}
