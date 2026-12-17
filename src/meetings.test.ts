import {it,expect} from "vitest";
// @ts-expect-error Node-only module
import {parse,adapters} from "../scripts/ingest-meetings/adapters.mjs";
import text from "../scripts/ingest-meetings/example.html?raw";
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