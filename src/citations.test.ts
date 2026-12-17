import {expect,it} from "vitest";
import {validate,redact} from "../supabase/functions/_shared/citations";
it("rejects missing and unresolved citations and removes private names",()=>{
 const docs=[{id:"a",url:"https://example.invalid",kind:"agenda",text_extracted:["Alex Example spoke."]}];
 const line={section:"summary",text:"Alex Example spoke.",refs:[{document:"a",page:1,quote:"spoke."}]};
 expect(validate([line],docs,"recap")[0].text).toBe("a resident spoke.");
 expect(redact("Select Board")).toBe("Select Board");
 expect(()=>validate([{...line,refs:[]}],docs,"recap")).toThrow();
 expect(()=>validate([line],[], "recap")).toThrow();
 expect(()=>validate([line],docs,"explainer")).toThrow();
});
it("accepts only timestamps present in the referenced transcript",()=>{
 const docs=[{id:"t",kind:"transcript",url:"https://example.invalid/video",text_extracted:["[42] Vote carried"]}];
 const line=(second:number)=>({section:"summary",text:"Vote carried",refs:[{document:"t",quote:"Vote carried",page:1,second}]});
 expect(validate([line(42)],docs,"recap")[0].refs[0].url).toContain("#t=42");
 expect(()=>validate([line(43)],docs,"recap")).toThrow();
});