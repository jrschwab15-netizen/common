import {expect,it} from "vitest";
// @ts-expect-error Offline Node projection
import {snapshot} from "../scripts/score-civic.mjs";
it("does not issue a score from missing evidence",()=>{
 const output=snapshot({items:[],form:"open_town_meeting",coverage:{meetings:0,bodies:0},review:{},asOf:"2026-12-17"});
 expect(output.status).toBe("INSUFFICIENT_DATA");expect(output.score).toBeNull();
});
import {isMature,type CivicItem} from "./governance-index-scoring";
it("allows a longer decision cycle for annual town meetings",()=>{
 const item={status:"proposed",raisedOn:"2025-01-01"} as CivicItem;
 expect(isMature(item,"2026-01-02")).toBe(true);
 expect(isMature(item,"2026-01-02",true)).toBe(false);
 expect(isMature(item,"2026-08-01",true)).toBe(true);
});