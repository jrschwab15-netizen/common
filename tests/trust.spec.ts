import {test,expect} from "@playwright/test";
test("clerks can find corrections and support without sending",async({page})=>{
 await page.goto("/#/contact");
 await page.getByRole("main").getByRole("link",{name:"Contact Common"}).click();
 await expect(page.getByRole("heading",{name:"Contact Common"})).toBeVisible();
 await page.goto("/#/about");
 await expect(page.getByText(/Placeholder awaiting/)).toBeVisible();
});