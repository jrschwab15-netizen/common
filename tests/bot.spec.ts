import {test,expect} from "@playwright/test";
test("CommonBot explains access and offers a correction path",async({page})=>{
  await page.goto(process.env.COMMON_E2E_PREVIEW==="1"?"/bot/":"/#/bot");
  await expect(page.getByRole("heading",{name:"How CommonBot works"})).toBeVisible();
  await expect(page.getByText(/follows robots.txt/)).toBeVisible();
  await expect(page.getByRole("link",{name:/Contact Common about/})).toHaveAttribute("href","#/support");
});
