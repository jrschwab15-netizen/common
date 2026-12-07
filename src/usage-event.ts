import {useEffect,useRef} from "react";
import {useLocation} from "react-router-dom";
import {api} from "./lib";

type UsageEvent="town_view"|"index_view"|"report_started";

export function useUsageEvent(event:UsageEvent) {
  const {key}=useLocation();
  const last=useRef<string|null>(null);
  useEffect(()=>{
    if (!["ourcommon.co","www.ourcommon.co"].includes(location.hostname)) return;
    if(last.current===key)return;
    last.current=key;
    void api("usage-event",{event_id:crypto.randomUUID(),event_name:event}).catch(()=>{});
  },[event,key]);
}
