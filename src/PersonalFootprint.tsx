import {useEffect,useState} from "react";
import {supabase} from "./lib";

type Footprint = {reports:number;improvements:number;towns:number;milestones:string[]};

export default function PersonalFootprint() {
  const [data,setData]=useState<Footprint|null>();
  useEffect(()=>{
    const request=new AbortController();
    void supabase.rpc("my_footprint").abortSignal(request.signal).then(({data,error})=>{
      if(!request.signal.aborted)setData(error?null:data);
    });
    return ()=>request.abort();
  },[]);
  return <section className="city-statistics" aria-labelledby="footprint-title">
    <h2 id="footprint-title">My footprint</h2>
    {data===undefined ? <p role="status">Loading your footprint…</p> : data===null
      ? <p role="status">Your footprint is temporarily unavailable.</p> : <>
      <dl className="city-statistics-totals">
        <div><dt>Unique verified reports</dt><dd>{data.reports}</dd></div>
        <div><dt>Verified improvements</dt><dd>{data.improvements}</dd></div>
        <div><dt>Towns helped</dt><dd>{data.towns}</dd></div>
      </dl>
      {data.milestones.length>0 && <ul aria-label="Earned milestones">
        {data.milestones.map(milestone=><li key={milestone}>{milestone}</li>)}
      </ul>}
    </>}
  </section>;
}
