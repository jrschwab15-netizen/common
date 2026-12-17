import {expect,it} from "vitest";
// @ts-expect-error Node-only ingestion module
import {fromCover,verified,productionTarget,meetingFeed} from "../scripts/ingest-meetings/verification.mjs";
it("requires the same local date, document kind and board",()=>{
 const entry={type:"planning_board",scheduled_at:"2026-10-02T01:00:00Z"};
 const check=(text:string)=>verified(entry,"minutes",{text_extracted:[text]});
 expect(check("Planning Board Minutes, October 1, 2026")).toBe(true);
 expect(check("Planning Board Minutes, 10/01/2026")).toBe(true);
 expect(check("Planning Board Minutes, October 2, 2026")).toBe(false);
 expect(check("Planning Board Agenda, October 1, 2026")).toBe(false);
 expect(check("School Committee Minutes, October 1, 2026")).toBe(false);
 expect(check("")).toBe(false);
});
it("does not allow a preview or staging run to select production",()=>{
 expect(()=>productionTarget({})).toThrow();
 expect(()=>productionTarget({GITHUB_REF:"refs/heads/redesign/all"})).toThrow();
 expect(meetingFeed("budget")).toBe(false);
 expect(meetingFeed("meeting_portal")).toBe(true);
});

it("cross-checks an AgendaCenter cover with its dated URL and requires a time",()=>{
 const cover=(text:string)=>fromCover("https://example.invalid/AgendaCenter/ViewFile/Agenda/_10012026-12",{text_extracted:[text]},new Date("2026-11-01"));
 expect(cover("Planning Board Agenda October 1, 2026 7:00 PM")?.type).toBe("planning_board");
 expect(cover("Planning Board Agenda October 2, 2026 7:00 PM")).toBeNull();
 expect(cover("Planning Board Agenda October 1, 2026")).toBeNull();
});