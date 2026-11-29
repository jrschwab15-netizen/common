import { test, expect } from "@playwright/test";
test("home stays public, guest reporting works, and emergency stops photos", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /A public record/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Quick Report", exact: true }).first().click();
  await expect(
    page.getByRole("button", { name: "Continue as guest" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await page.getByRole("button", { name: "Yes / unsure" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Photo collection is paused",
  );
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.getByRole("button", { name: "No immediate emergency" }).click();
  await page.getByText("Manual location & place details", {exact:true}).click();
  await page
    .getByRole("textbox", { name: "Latitude", exact: true })
    .fill("42.36");
  await page
    .getByRole("textbox", { name: "Longitude", exact: true })
    .fill("-71.06");
  await page
    .getByRole("textbox", { name: "Private location description" })
    .fill("Public sidewalk near the library");
  await page.getByRole("button", { name: "Continue to photo" }).click();
  await expect(
    page.getByRole("heading", { name: "Add a photo and category" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review report", exact: true }),
  ).toBeDisabled();
  await page.route("**/functions/v1/common-api", route => {
    const request = route.request().postDataJSON();
    if (request?.action === "intake") {
      return route.fulfill({ json: { id: "test-report", token: "test-token", status: "under_review" } });
    }
    if (request?.action === "finalize") {
      expect(request).toMatchObject({ id: "test-report", token: "test-token", publish: true });
      return route.fulfill({ json: { id: "test-report", status: "accepted" } });
    }
    return route.continue();
  });
  await page.locator("input[type=file]").first().setInputFiles("public/brand/common-mark.png");
  await page.getByRole("button", { name: "Review report" }).click();
  await page.getByRole("button", { name: "Edit note" }).click();
  await page.getByRole("textbox", { name: "Note", exact: true }).fill("Beside the library entrance.");
  await page.getByRole("button", { name: "Save and return to review" }).click();
  await expect(page.getByText("Beside the library entrance.")).toBeVisible();
  await expect(page.getByText("Approximate map pin")).toBeVisible();
  await page.getByRole("button", { name: "Publish report" }).click();
  await expect(page.getByRole("heading", { name: "Thanks for looking out for your community." })).toBeVisible();
  await expect(page.getByText(/Your report is on the map with an approximate location/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Track my report" })).toHaveAttribute("href", "#/track/test-report/test-token");
  await expect(page.getByRole("link", { name: "Save this report to an account" })).toHaveAttribute("href", "#/auth?claim=test-report");
  await page.getByRole("link", { name: "Quick Report", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continue as guest" })).toBeVisible();
});
test("unknown route has a useful fallback and layout fits narrow screens", async ({
  page,
}) => {
  await page.goto("/#/does-not-exist");
  await expect(
    page.getByRole("heading", { name: "Page not found." }),
  ).toBeVisible();
  await page.goto("/");
  const width = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.scroll).toBeLessThanOrEqual(width.viewport);
});
test("directory search uses official live records and keyboard selection", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search a Massachusetts city, town, or neighborhood" });
  await search.fill("Cambridge");
  await expect(page.getByRole("listbox").getByRole("option").first()).toContainText("Cambridge");
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Cambridge." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cambridge issue map", exact: true })).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Cambridge report summary" }),
  ).toBeVisible();
  await expect(page.getByText("Reporting coverage & data sources", {exact:true})).toBeVisible();
});


