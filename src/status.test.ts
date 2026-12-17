import {expect,it} from "vitest";
import {status} from "./status";
it("checks the 180 day boundary and honors completion",()=>{
 const item={proposed_on:"2026-06-19",civic_events:[]};
 expect(status(item,"2026-12-15")).toBe("boarding");
 expect(status(item,"2026-12-16")).toBe("stalled");
 expect(status({...item,civic_events:[{kind:"completed",occurred_on:"2026-07-01"}]},"2026-12-16")).toBe("landed");
});
it("ignores future dates when checking for silence",()=>{
 expect(status({proposed_on:"2025-01-01",civic_events:[{occurred_on:"2027-01-01",kind:"completed"}]},"2026-12-17")).toBe("stalled");
});