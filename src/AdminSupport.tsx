import {useEffect,useState} from "react";
import {adminSupabase} from "./admin-auth";

type SupportRequest={id:string;request_type:string;description:string;email:string|null;report_url:string|null};

export default function AdminSupport() {
  const [requests,setRequests]=useState<SupportRequest[]>();
  const [error,setError]=useState("");
  async function load(handled?:string) {
    const {data,error}=await adminSupabase.rpc("review_support_requests",{p_handled:handled??null});
    setError(error ? "Could not update the support queue." : "");
    if(!error)setRequests(data);
  }
  useEffect(()=>{void load();},[]);
  return <section className="page">
    <h1>Private support requests</h1>
    {error&&<p role="alert">{error}</p>}
    {requests?.length===0&&<p>No requests are awaiting review.</p>}
    {requests?.map(request=><article className="notice" key={request.id}>
      <h2>{request.request_type==="takedown"?"Takedown request":"Support request"}</h2>
      <p>{request.description}</p>
      {request.email&&<p>Reply email · {request.email}</p>}
      {request.report_url&&<p>Report link · {request.report_url}</p>}
      <button type="button" onClick={()=>void load(request.id)}>Mark handled</button>
    </article>)}
  </section>;
}
