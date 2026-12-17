import {expect,it} from "vitest";
// @ts-expect-error Node renderer
import {describe as render} from "../scripts/public-records.mjs";
it("escapes content and excludes unpublished and private records",()=>{
 const thread={title:"<script>",slug:"bridge",summary:"Example",published:true};
 expect(render({...thread,published:false})).toBeNull();
 expect(render(thread).title).toBe("&lt;script&gt;");
 expect(render(thread).json).not.toContain("<script>");
 expect(()=>render({...thread,slug:"../danger"})).toThrow();
});
it("builds a sourced share card for a stalled vote",()=>{
 const page=render({id:"roof",title:"Roof",summary:"Example",proposed_on:"2020-01-01",published:true,civic_events:[{occurred_on:"2020-04-02",kind:"adopted",summary:"Approved",source_url:"https://example.invalid",page:1}]});
 expect(page.card.status).toBe("Stalled");expect(page.card.source).toBe("example.invalid");
 expect(page.path).toBe("/civic/items/roof/");expect(page.html).toContain("#page=1");
});