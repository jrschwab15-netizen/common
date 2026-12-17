type Sentence={text:string;section:string;refs:{url:string}[]};
export type Job={id:string;member_id:string;topic:string;name:string;change?:string;path:string;civic_frequency:string;
 body_name?:string;minutes_approved_at:string|null;sentences?:Sentence[]};
const verbs:Record<string,[string,string]>={
 agenda:["Agenda posted","New agenda available"],permit:["Permit item posted","Permit added to the record"],
 zoning:["Zoning item posted","New zoning record"],meeting:["Meeting scheduled","Meeting added to the calendar"],
 vote:["Vote recorded","Board voted"],status:["Status changed","New action recorded"],
 recap:["Meeting recap published","New meeting recap"],street:["Street report closed","Street repair confirmed"]
};
export function digest(jobs:Job[],slot:{variant:0|1;invite:string;joined:number}){
 const heading=(job:Job)=>[job.name,verbs[job.topic][slot.variant],job.change||job.body_name].filter(Boolean).join(" · ").replace(/[\r\n]/g," ");
 const subject=(jobs[0].civic_frequency==="sunday"?"Sunday · ":"")+heading(jobs[0]).slice(0,140);
 const body=jobs.map(job=>{
  const lines=job.sentences??[];
  const section=(title:string,entries:Sentence[])=>entries.length?title+"\n"+entries.map(x=>x.text+"\n"+x.refs.map(r=>r.url).join(" ")).join("\n"):"";
  return [heading(job),job.topic==="recap"&&!job.minutes_approved_at?"Unofficial until minutes are approved":"",
   section("The big thing",lines.slice(0,1)),section("Why it matters",lines.slice(1).filter(x=>x.section==="summary")),
   section("Also",lines.slice(1).filter(x=>x.section==="decision")),section("Next meeting",lines.slice(1).filter(x=>x.section==="next")),
   "https://ourcommon.co/#"+job.path].filter(Boolean).join("\n\n");
 }).join("\n\n");
 return {subject,text:body+"\n\nInvite a neighbor · "+slot.joined+" joined\nhttps://ourcommon.co/#/auth/member?ref="+encodeURIComponent(slot.invite)+"\n\nChange schedule or unsubscribe at https://ourcommon.co/#/my-reports"};
}
