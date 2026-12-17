import {test,expect} from "@playwright/test";
import axe from "axe-core";
import {readFileSync} from "node:fs";
const example=JSON.parse(readFileSync("tests/fixtures/capital.json","utf8"));
for(const width of [1440,768,390,320])test("Civic records fit "+width,async({page})=>{
 await page.setViewportSize({width,height:850});
 await page.route("**/rest/v1/**",r=>{
  const item={...example,id:"example",municipality_id:"town",civic_events:example.civic_events.map((e:any)=>({...e,page:1,source_url:"https://example.invalid",summary:example.summary})),civic_responses:[]};
  const url=r.request().url();
  const recap=url.includes("recap");
  const pub={id:"test",body_name:"Example board",scheduled_at:"2026-01-10T16:00Z",kind:recap?"recap":"explainer",sentences:[{section:recap?"summary":"proposal",text:example.title,refs:[{url:"https://example.invalid",page:1}]}]};
  return r.fulfill({json:url.includes("pulse_results")?[{id:"p",question:"Example question",total:49,ends_at:"2020-01-01",yes:42}]:url.includes("civic_items")?[item]:url.includes("civic_publications")?[pub]:[]});
 });
 for(const path of ["threads/example","recap/recap","explain/example","index/example"]){
  await page.goto("/#/civic/"+path);
  await expect(page.locator("main h1").first()).toBeVisible();
  if(path.startsWith("threads")){await expect(page.getByText(/49 responses/)).toContainText("Not a scientific poll");await expect(page.getByText("Yes 42",{exact:false})).toHaveCount(0);await page.locator(".chip summary").click();await expect(page.locator(".chip p")).toBeVisible()}
  if(path.startsWith("recap"))await expect(page.getByText("Unofficial until minutes are approved")).toBeVisible();
  if(path.startsWith("explain"))await expect(page.getByText(/No public statement against/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.addScriptTag({content:axe.source});
  await page.evaluate(()=>Promise.all(document.querySelector("main")!.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
  const violations=await page.evaluate(async()=>(await (window as any).axe.run("main",{runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]})).violations.map((v:any)=>[v.id,v.nodes.map((n:any)=>n.failureSummary+" "+n.html)]));
  expect(violations).toEqual([]);
 }
});