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