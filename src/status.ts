export const version="2026-12-17.1";
export type ItemState={proposed_on:string;due_on?:string|null;external_hold?:boolean;civic_events:{occurred_on:string;kind:string}[]};
export function lastAction(item:ItemState,asOf:string){
 return item.civic_events.reduce((date,e)=>e.occurred_on<=asOf&&e.occurred_on>date?e.occurred_on:date,item.proposed_on);
}
export function status(item:ItemState,asOf=new Date().toISOString().slice(0,10)){
 const events=item.civic_events.filter(e=>e.occurred_on<=asOf).sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on));
 const last=events[0];
 if(events.some(e=>e.kind==="completed"))return "landed";
 if(events.some(e=>["rejected","withdrawn"].includes(e.kind)))return "cancelled";
 if(Date.parse(asOf)-Date.parse(lastAction(item,asOf))>=180*86400000)return "stalled";
 if(item.external_hold || (item.due_on&&item.due_on<asOf))return "delayed";
 return !last||last.kind==="raised"?"boarding":"onTrack";
}