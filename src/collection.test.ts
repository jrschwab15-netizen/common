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
it("does not treat a meeting room name as the board that is meeting",()=>{
 // Cover text from lexingtonma.gov AgendaCenter _12172026-4534, retrieved 2026-12-18.
 const text="NOTICE OF PUBLIC MEETING Affordable Housing Trust Meeting Agenda TO BE HELD HYBRID ON ZOOM AND IN-PERSON IN THE SELECT BOARD MEETING ROOM, TOWN OFFICE BUILDING December 17, 2026, 10:30 a.m.";
 expect(fromCover("https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12172026-4534",{text_extracted:[text]},new Date("2026-12-18"))).toBeNull();
 const real="NOTICE OF PUBLIC MEETING Select Board Meeting Agenda HYBRID IN THE SELECT BOARD MEETING ROOM December 21, 2026, 6:30 p.m.";
 expect(fromCover("https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12212026-4547",{text_extracted:[real]},new Date("2026-12-18"))?.type).toBe("select_board");
});

it("lets only the cover title decide the board, not the agenda items",async()=>{
 // Full cover text from lexingtonma.gov AgendaCenter _12172026-4534, retrieved 2026-12-18 (shortened after the first items).
 const text="NOTICE OF PUBLIC MEETING  \nAffordable Housing Trust  \nMeeting Agenda \nTO BE HELD HYBRID ON ZOOM AND IN-PERSON IN THE SELECT BOARD MEETING ROOM, \nTOWN OFFICE BUILDING \nDecember 17, 2026, 10:30 a.m. \nCall to order anticipated at 10:30 a.m. \n \n1. Approve Meeting Minutes \n2. Chair, Select Board, Board/Committee Liaison and RHSO/staff report \n";
 expect(fromCover("https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12172026-4534",{text_extracted:[text]},new Date("2026-12-18"))).toBeNull();
 const medford="Medford City Council \nMedford, Massachusetts \nThe Twenty-Second Regular Meeting, December 15, 2026 \nAgenda";
 expect(verified({type:"city_council",scheduled_at:"2026-12-16T00:00:00.000Z"},"agenda",{text_extracted:[medford]})).toBe(true);
});

it("takes the start time from the agenda cover, right after the meeting date",async()=>{
 // @ts-expect-error Node-only module
 const {fromListing}=await import("../scripts/ingest-meetings/verification.mjs");
 const item={type:"select_board",date:"2026-12-21",agenda:"https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12212026-4543",minutes:null};
 const cover="NOTICE OF PUBLIC MEETING Select Board Hybrid Meeting Agenda IN THE SELECT BOARD MEETING ROOM December 21, 2026, 6:30 p.m. Call to order anticipated at 6:30 p.m.";
 const row=fromListing(item,{text_extracted:[cover]},new Date("2026-12-18"));
 expect(new Date(row!.scheduled_at).toLocaleString("en-US",{timeZone:"America/New_York"})).toBe("12/21/2026, 6:30:00 PM");
 expect(row!.status).toBe("scheduled");
 expect(fromListing(item,{text_extracted:["Select Board Meeting Agenda December 14, 2026, 6:30 p.m."]})).toBeNull();
 expect(fromListing(item,{text_extracted:["Select Board Meeting CANCELLED December 21, 2026, 6:30 p.m."]})).toBeNull();
 expect(fromListing(item,{text_extracted:["Select Board Meeting Agenda December 21, 2026 Posted 12/17/2026 3:07 PM"]})).toBeNull();
});
