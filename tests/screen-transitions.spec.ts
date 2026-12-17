import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`screen transitions respect ${reducedMotion}`, async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 42.365, longitude: -71.105 });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(() => {
      const animatedScreens: string[] = [];
      Object.assign(window, { animatedScreens });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.matches("main, .report-flow, .report-type-grid")) {
          animatedScreens.push(this.matches("main") ? "page" : this.matches(".report-flow") ? "report" : "categories");
        }
        return animate.apply(this, args);
      };
    });

    await page.goto("/#/methodology");
    await expect(page.getByRole("heading", { name: "Evidence before conclusions." })).toBeVisible();
    await page.locator(".town-nav a[href='#/report']").click();
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await page.getByRole("button", { name: "No immediate emergency" }).click();
    await page.getByRole("button", { name: "Continue to photo" }).click();
    await expect(page.getByRole("heading", { name: "Add a photo and category" })).toBeFocused();
    await page.getByRole("button", { name: "Trash & cleanliness" }).click();
    await expect(page.getByRole("button", { name: "Overflowing public bin" })).toBeVisible();

    const animated = await page.evaluate(() => Reflect.get(window, "animatedScreens"));
    if (reducedMotion === "reduce") expect(animated).toEqual([]);
    else expect(animated).toEqual(expect.arrayContaining(["page", "report", "categories"]));
  });
}
