import {test,expect} from "@playwright/test";
import {directory} from "./directory";
test("town navigation remembers a verified selection and keeps missing scores empty",async({page})=>{
  await directory(page,"Boston");
  await page.goto("/#/town-commons/boston-ma-35");
  await expect(page.getByText("Follow-through",{exact:true})).toBeVisible();
  await expect(page.getByText(/No meeting archive yet/)).toBeVisible();
  const nav=page.getByRole("navigation",{name:"Main navigation"});
  await expect(nav.getByRole("link")).toHaveText(["Town","Threads","Report","Numbers","You"]);
  await nav.getByText("Threads").click();
  await expect(page.getByRole("heading",{name:"Boston · Threads"})).toBeVisible();
  await nav.getByText("Numbers").click();
  await expect(page.getByRole("heading",{name:"Boston · Numbers"})).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/town-commons\/boston-ma-35$/);
  await page.setViewportSize({width:320,height:720});
  await expect.poll(async()=> (await nav.boundingBox())!.y).toBeGreaterThan(600);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
