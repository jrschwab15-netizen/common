import {test,expect,type Page} from "@playwright/test";
import axe from "axe-core";
const slug="lexington-ma-155";
async function seed(page:Page){
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/,r=>r.abort());
 const town={id:"town",name:"Lexington",slug,government_form:"rep_town_meeting",coverage:{},boundary:null,imported_at:"2026-01-01"};
 const item={id:"item",title:"Example library roof",summary:"Example only. Repair referred to committee.",municipality_id:"town",thread_id:"thread",proposed_on:"2024-01-01",civic_events:[{occurred_on:"2024-02-12",kind:"referred",summary:"Referred",source_url:"https://example.invalid",page:3}],civic_responses:[]};
 const rows:Record<string,unknown>={
 municipalities:town,civic_flags:["civic_enabled","recaps_enabled"].map(flag=>({municipality_id:"town",flag,enabled:true})),
 stalled_candidates:[{...item,board_name:"Planning Board",body_id:"board"}],
 civic_threads:[{...item,slug:"example"}],civic_items:[item],
 town_numbers:[{metric:"operating_budget",amount:1234567890,peer_median:null,url:"https://example.invalid",fiscal_year:2026},{metric:"bond_rating",rating:"AAA",peer_median:null,url:"https://example.invalid",fiscal_year:2026},{metric:"single_family_bill",amount:12345,peer_median:null,url:"https://example.invalid",fiscal_year:2026},{metric:"residential",amount:11.2,peer_median:12.5,url:"https://example.invalid",fiscal_year:2026}],
 civic_coverage:[{municipality_id:"town",meetings:8,bodies:2,last_success:"2026-10-01",minutes_share:0.75}],
 civic_publications:[{id:"example",municipality_id:"town",kind:"recap",body_name:"Example Select Board",scheduled_at:"2026-10-01T19:00Z",sentences:[{section:"summary",text:"Example only. Roof bid accepted.",refs:[{page:2,url:"https://example.invalid"}]}]}]
 };
 await page.route("**/rest/v1/**",r=>r.fulfill({json:rows[new URL(r.request().url()).pathname.split("/").pop()!]??[]}));
}
for(const width of [375,390,1440])test("first visits at "+width,async({page},info)=>{
 test.skip(info.project.name!=="desktop");
 await page.setViewportSize({width,height:812});await seed(page);
 const audit=async(name:string)=>{
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 if(width===375)return;
 await page.screenshot({path:"test-results/site-fix/"+name+"-"+width+".png",fullPage:true});
 await page.addScriptTag({content:axe.source});
 const issues=await page.evaluate(async()=>(await (window as any).axe.run("main",{runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]})).violations.map((v:any)=>[v.id,v.nodes.map((n:any)=>n.html)]));
 expect.soft(issues,name).toEqual([]);
 };
 await page.goto("/");await expect(page.locator(".welcome")).toBeVisible();await audit("home");
 await page.getByRole("link",{name:"Lexington",exact:true}).click();
 await expect(page.getByText("Example library roof",{exact:false}).first()).toBeVisible();
 expect.soft(await page.evaluate(()=>document.documentElement.scrollHeight)).toBeLessThanOrEqual(2436);
 await audit("town");
 const open=async()=>{await page.goto("/#/town-commons/"+slug);await expect(page.locator(".town-intro")).toBeVisible()};
 await page.getByRole("link",{name:/Example Select Board/}).click();await expect(page.getByText(/Roof bid accepted/)).toBeVisible();await expect(page.getByRole("button",{name:"Follow town"})).toBeVisible();await audit("recap");
 await open();await page.getByRole("link",{name:/Example library roof/}).click();await expect(page.locator("summary").first()).toContainText("Stalled");await audit("thread");
 await open();await page.locator(".town-nav").getByText("Threads").click();
 await page.getByRole("link",{name:/Stalled items/}).click();await expect(page.getByText("See the history")).toBeVisible();
 await open();await page.locator(".town-nav").getByText("Numbers").click();await expect(page.getByText(/Residential tax/)).toBeVisible();await audit("numbers");
 await open();await page.getByRole("link",{name:/View Streets/}).click();await expect(page.locator(".city-explorer")).toBeVisible();await audit("streets");
 await page.locator(".town-nav").getByText("Report").click();await expect(page.getByRole("button",{name:"Continue as guest"})).toBeVisible();await audit("report");
});

test("town ready within two seconds on a throttled phone",async({page},info)=>{
 test.skip(info.project.name!=="desktop"||process.env.COMMON_E2E_PREVIEW!=="1");
 await page.setViewportSize({width:390,height:844});await seed(page);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
 await cdp.send("Network.enable");
 await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:60,downloadThroughput:1250000,uploadThroughput:500000});
 await page.goto("/#/town-commons/"+slug,{waitUntil:"domcontentloaded"});
 const elapsed=await page.evaluate(()=>new Promise<number>(resolve=>{
  function ready(){if(document.querySelector(".town-intro h1")?.textContent==="Lexington"&&document.querySelector(".town-intro .street-call"))resolve(performance.now());else requestAnimationFrame(ready)}
  ready();
 }));
 console.log("Throttled town ready",elapsed);
 expect(elapsed).toBeLessThan(2000);
});