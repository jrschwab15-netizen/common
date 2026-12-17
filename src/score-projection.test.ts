import {expect,it} from "vitest";
// @ts-expect-error Offline Node projection
import {snapshot} from "../scripts/score-civic.mjs";
it("does not issue a score from missing evidence",()=>{
 const output=snapshot({items:[],form:"open_town_meeting",coverage:{meetings:0,bodies:0},review:{},asOf:"2026-12-17"});
 expect(output.status).toBe("INSUFFICIENT_DATA");expect(output.score).toBeNull();
});