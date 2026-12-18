import {it,expect} from "vitest";
// @ts-expect-error Node-only module
import {parse,adapters} from "../scripts/ingest-meetings/adapters.mjs";
import text from "../scripts/ingest-meetings/example.html?raw";
import lexington from "../scripts/ingest-meetings/fixtures/lexington-agendacenter.html?raw";
it("archives only dated, in-window public meetings",()=>{
 const page={url:"https://example.invalid/",text};
 expect(parse(page,"civicplus_agendacenter",new Date("2026-12-01"))[0].docs[0].kind).toBe("agenda");
 expect(parse(page,"unknown",new Date("2029-01-01"))).toHaveLength(0);
 for(const p of Object.keys(adapters))expect(parse({...page,text:JSON.stringify([{bodyName:"Select Board",meetingDate:"2026-09-12T12:00Z"}])},p,new Date("2026-12-01"))).toHaveLength(1);
});

it("reads a Legistar envelope, cancellation and archived video",()=>{
 const event={EventBodyName:"City Council",EventDate:"2026-10-14T00:00:00",EventTime:"7:00 PM",EventAgendaStatusName:"Cancelled",EventVideoPath:"https://example.invalid/video"};
 const page={url:"https://example.invalid/",text:JSON.stringify({value:[event]})};
 expect(parse(page,"legistar",new Date("2026-12-01"))[0]).toMatchObject({type:"city_council",status:"cancelled",video_url:event.EventVideoPath});
});
it("reads CivicClerk events as Boston local time with official file links",()=>{
 const event={eventName:"City Council Regular Meeting",categoryName:"City Council",startDateTime:"2026-12-15T19:00:00Z",isDeleted:false,
  publishedFiles:[{fileId:1069,type:"Agenda",url:"stream/MEDFORDMA/a.pdf"},{fileId:1071,type:"Agenda Packet",url:"stream/MEDFORDMA/b.pdf"}]};
 const page={url:"https://medfordma.api.civicclerk.com/v1/Events?$top=1",text:JSON.stringify({value:[event]})};
 const [row]=parse(page,"civicclerk",new Date("2026-12-17T12:00:00-05:00"));
 expect(row.type).toBe("city_council");
 expect(new Date(row.scheduled_at).toLocaleString("en-US",{timeZone:"America/New_York"})).toBe("12/15/2026, 7:00:00 PM");
 expect(row.docs).toEqual([{kind:"agenda",url:"https://medfordma.api.civicclerk.com/v1/Meetings/GetMeetingFileStream(fileId=1069,plainText=false)"}]);
});

it("converts Boston wall time across daylight saving",async()=>{
 // @ts-expect-error Node-only module
 const {boston}=await import("../scripts/ingest-meetings/adapters.mjs");
 expect(boston("2026-07-01T19:00:00")).toBe("2026-07-01T23:00:00.000Z");
 expect(boston("2026-12-15T19:00:00")).toBe("2026-12-16T00:00:00.000Z");
});

it("follows only same-host OData next links",async()=>{
 // @ts-expect-error Node-only module
 const {nextPages}=await import("../scripts/ingest-meetings/adapters.mjs");
 const url="https://medfordma.api.civicclerk.com/v1/Events?$top=15";
 expect(nextPages({url,text:JSON.stringify({value:[],"@odata.nextLink":"https://medfordma.api.civicclerk.com/v1/Events?$skip=15"})})).toEqual(["https://medfordma.api.civicclerk.com/v1/Events?$skip=15"]);
 expect(nextPages({url,text:JSON.stringify({value:[],"@odata.nextLink":"https://elsewhere.example/v1/Events"})})).toEqual([]);
 expect(nextPages({url,text:"<html></html>"})).toEqual([]);
});

it("never reads a CivicPlus posting stamp as the meeting time",()=>{
 // Row shape from lexingtonma.gov/AgendaCenter, retrieved 2026-12-18.
 const row=`<table><tr class="catAgendaRow"><td><h3 class="noMargin" id="_12212026-4546"><strong aria-label="Agenda for December 21, 2026"><abbr title="December">Dec</abbr> 21, 2026</strong> — Posted <abbr title="December">Dec</abbr> 17, 2026 4:48 PM </h3><p><a href="/AgendaCenter/ViewFile/Agenda/_12212026-4546">Appropriation Committee Meeting Agenda - December 21, 2026</a></p></td><td class="minutes"></td></tr></table>`;
 const page={url:"https://www.lexingtonma.gov/AgendaCenter",text:`<h2>Appropriation Committee</h2>`+row};
 expect(parse(page,"civicplus_agendacenter",new Date("2026-12-18T12:00:00-05:00"))).toEqual([]);
});

it("never reads a REVISED stamp in an agenda title as the meeting time",()=>{
 // Row text from lexingtonma.gov/AgendaCenter, retrieved 2026-12-18.
 const row=`<table><tr class="catAgendaRow"><td><h3><strong>Dec 21, 2026</strong> — Posted Dec 17, 2026 3:07 PM</h3><p><a href="/AgendaCenter/ViewFile/Agenda/_12212026-4547">REVISED Select Board Hybrid Meeting Agenda with Executive Session - December 21, 2026 - REVISED 12/17/2026 3:07 PM</a></p></td></tr></table>`;
 const page={url:"https://www.lexingtonma.gov/AgendaCenter",text:`<h2>Select Board</h2>`+row};
 expect(parse(page,"civicplus_agendacenter",new Date("2026-12-18T12:00:00-05:00"))).toEqual([]);
});

it("reads Lexington's Agenda Center by committee heading and row date",async()=>{
 // @ts-expect-error Node-only module
 const {agendaCenterListings}=await import("../scripts/ingest-meetings/adapters.mjs");
 const text=lexington;
 const page={url:"https://www.lexingtonma.gov/AgendaCenter",text};
 const items=agendaCenterListings(page,new Date("2026-12-18T12:00:00-05:00"));
 expect(items).toEqual([
  {type:"select_board",date:"2026-12-21",agenda:"https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12212026-4543",minutes:null},
  {type:"select_board",date:"2026-12-14",agenda:"https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12142026-4521",minutes:null},
  {type:"finance_committee",date:"2026-12-21",agenda:"https://www.lexingtonma.gov/AgendaCenter/ViewFile/Agenda/_12212026-4546",minutes:null},
 ]);
 expect(parse(page,"civicplus_agendacenter",new Date("2026-12-18"))).toEqual([]);
});
