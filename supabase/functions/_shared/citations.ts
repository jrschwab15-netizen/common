export type Source={id:string;url:string;text_extracted:string[];kind:string};
type Sentence={section:string;text:string;refs:{document:string;page:number;quote:string;second?:number}[]};
const clean=(s:string)=>s.replace(/\s+/g," ").trim();
export function redact(s:string,allowed:string[]=[]){
 return s.replace(/\b[A-Z][\p{L}'’-]+(?:\s+(?:[A-Z]\.?|[A-Z][\p{L}'’-]+)){1,4}\b/gu,name=>
 allowed.includes(name)||/^(Select Board|City Council|Town Meeting|School Committee|Planning Board|Finance Committee)$/.test(name)?name:"a resident")
 .replace(/\S+@\S+\.\S+|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/g,"[removed]");
}
export function validate(lines:Sentence[],docs:Source[],kind:string,allowed:string[]=[]){
 if(!Array.isArray(lines)||!lines.length||lines.length>80)throw Error("Missing draft");
 const sections=kind==="recap"?["summary","decision","next"]:["proposal","passes","fails","cost","perHome","proposer","for","against"];
 for(const key of kind==="recap"?["summary"]:["proposal","passes","fails","proposer"])if(!lines.some(x=>x.section===key))throw Error("Incomplete draft");
 return lines.map(line=>{
   if(!sections.includes(line.section)||!line.text?.trim()||!Array.isArray(line.refs)||!line.refs.length||/[.!?]\s+[A-Z]/.test(line.text))throw Error("One sourced sentence required");
   const text=redact(clean(line.text),allowed);
   const refs=line.refs.map(r=>{
     const d=docs.find(x=>x.id===r.document),page=d?.text_extracted[r.page-1];
     if(!d||!Number.isInteger(r.page)||!page||!r.quote?.trim()||!clean(page).includes(clean(r.quote)))throw Error("Unresolved citation");
     if(["for","against"].includes(line.section)&&(!clean(r.quote).includes(text)||!allowed.some(name=>text.includes(name))))throw Error("Named public quote required");
     const video=d.kind==="transcript"&&Number.isInteger(r.second)&&Number(r.second)>=0&&page.includes("["+r.second+"]");
     if(r.second!=null&&!video)throw Error("Timestamp missing");
     return {document:d.id,page:r.page,url:d.url+(video?"#t="+r.second:"#page="+r.page)};
   });
   return {section:line.section,text,refs};
 });
}
