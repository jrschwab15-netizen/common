import {test,expect} from "vitest";
import {digest} from "../supabase/functions/_shared/digest";
test("Sunday digest rotates wording, names the change and keeps recap sources",()=>{
 const job={member_id:"u",id:"a",topic:"recap",body_name:"Planning Board",name:"Example",path:"/civic/recap/a",civic_frequency:"sunday",minutes_approved_at:null,sentences:[{text:"Roof bid approved.",section:"summary",refs:[{url:"https://example.invalid/#page=4"}]}]};
 const jobs=[job,{...job,topic:"vote",change:"Bid approved 4 to 1",sentences:[]}];
 const a=digest(jobs,{variant:0,invite:"code",joined:3});
 expect(a.subject).not.toEqual(digest(jobs,{variant:1,invite:"code",joined:3}).subject);
 for(const text of ["Unofficial","Roof bid","page=4","4 to 1","3 joined","?ref=code","unsubscribe"])expect(a.text).toContain(text);
});
