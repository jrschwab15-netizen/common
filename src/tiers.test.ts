import {expect,it} from "vitest";
import {entitlement,exportCell} from "../supabase/functions/_shared/tiers";
it("does not unlock a disabled tier or emit spreadsheet formulas",()=>{
 expect(entitlement("pro",true,false)).toBeNull();
 expect(entitlement("pro",false,true)).toBe("pro");
 expect(exportCell(" =1")).toBe('"\' =1"');
});