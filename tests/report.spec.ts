import { directory } from "./directory";
import { test, expect } from "@playwright/test";
test("home stays public, guest reporting works, and emergency stops photos", async ({
  page,
}) => {
  await page.route("https://maps.googleapis.com/**", route => route.abort());
  await page.route("**/rest/v1/issues?*", route => route.fulfill({ json: [] }));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /See what your town/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "See how your town ranks" })).toHaveAttribute("href", "#/town-commons");
  await expect(page.getByRole("link", { name: "My footprint", exact: true })).toHaveAttribute("href", "#/auth/member?return=%2Fmy-reports");
  await page.getByRole("link", { name: "Report", exact: true }).first().click();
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
    .getByRole("textbox", { name: "Location description" })
    .fill("Public sidewalk near the library");
  await page.getByRole("button", { name: "Continue to photo" }).click();
  await page.getByRole("button",{name:"Trash & cleanliness"}).click();
  await page.getByRole("button",{name:"Litter",exact:true}).click();
  await page.getByRole("button",{name:"Back to categories"}).click();
  await expect(page.getByText("Selected: Litter")).toBeVisible();
  await page.getByRole("searchbox",{name:"Search issue types"}).fill("pothole");
  await expect(page.getByRole("button",{name:"Pothole"})).toBeVisible();
  await page.getByRole("searchbox",{name:"Search issue types"}).clear();
  await expect(
    page.getByRole("heading", { name: "Add a photo and category" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue to publish", exact: true }),
  ).toBeDisabled();
  await page.route("**/functions/v1/common-api", route => {
    const request = route.request().postDataJSON();
    if (request?.action === "intake") {
      return route.fulfill({ json: { id: "test-report", token: "test-token", status: "under_review" } });
    }
    if (request?.action === "finalize") {
      expect(request).toMatchObject({ id: "test-report", token: "test-token", publish: true, public_details: true, accepted_terms: true, photo_use_acknowledged: true });
      return route.fulfill({ json: { id: "test-report", status: "under_review" } });
    }
    return route.continue();
  });
  await page.locator("input[type=file]").first().setInputFiles("public/brand/common-mark.png");
  await page.getByRole("button", { name: "Continue to publish" }).click();
  await page.getByRole("button", { name: "Edit note" }).click();
  await page.getByRole("textbox", { name: "Note", exact: true }).fill("Beside the library entrance.");
  await page.getByRole("button", { name: "Save and return to publish" }).click();
  await expect(page.getByText("Beside the library entrance.")).toBeVisible();
  await expect(page.getByText("Public sidewalk near the library")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish report" })).toBeDisabled();
  const acknowledgement = page.getByRole("checkbox", { name: /consent to publishing my photo and any description/ });
  await expect(acknowledgement).toHaveAccessibleDescription(/anything else that could identify you or anyone else/);
  await acknowledgement.check();
  await page.getByRole("button", { name: "Publish report" }).click();
  await expect(page.getByRole("heading", { name: "Thanks for looking out for your community." })).toBeVisible();
  await expect(page.getByText(/Your report is awaiting review/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Track my report" })).toHaveAttribute("href", "#/track/test-report/test-token");
  await expect(page.getByRole("link", { name: "Save this report to an account" })).toHaveAttribute("href", "#/auth?claim=test-report");
  await page.getByRole("link", { name: "Report", exact: true }).click();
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
test("an older report shares photo and notes only after receipt opt-in", async ({ page }) => {
  const publicCase = { public_id: "public-test", public_details: false, geo_status: "reported_unverified" };
  let shared = false;

  await page.route("**/functions/v1/common-api", route => {
    const request = route.request().postDataJSON();
    if (request.action === "track") {
      return route.fulfill({ json: {
        id: "older-test", category: "Public graffiti", place_label: "Test location",
        status: "accepted", created_at: "2026-11-29T10:00:00Z", public_case: publicCase,
      } });
    }
    if (request.action === "share-details") {
      expect(request).toMatchObject({ id: "older-test", token: "private-test-token", photo_use_acknowledged: true });
      shared = true;
      return route.fulfill({ json: { public_case: publicCase, review_requested: true } });
    }
    if (request.action === "issue") {
      return route.fulfill({ json: {
        issue: {
          title: "Public graffiti", public_location: "Test location", public_note: shared ? "Paint on the public wall." : "",
          first_reported_at: "2026-11-29T10:00:00Z", maintenance_status: "open",
          agency_status: "none", verification_status: "unverified", routing_delivery_status: "unavailable",
        },
        events: [], photos: shared ? ["/brand/common-mark.png"] : [],
      } });
    }
    return route.continue();
  });
  await page.goto("/#/track/older-test/private-test-token");
  await page.getByText("Share this report’s photo and description", { exact: true }).click();
  expect(shared).toBe(false);
  await page.getByRole("button", { name: "Request photo and description review" }).click();
  await expect(page.getByRole("button", { name: "Request photo and description review" })).toHaveCount(0);
  expect(shared).toBe(true);
  await expect(page.getByText("Your photo and description are awaiting review.")).toBeVisible();
  publicCase.public_details = true;
  await page.getByRole("link", { name: "View public report" }).click();
  await expect(page.getByText("Paint on the public wall.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Report photo 1" })).toBeVisible();
});
test("directory search uses saved records and keyboard selection", async ({
  page,
}) => {
  await directory(page, "Cambridge");
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search by city, town, county, or neighborhood" });
  await search.fill("Cambridge");
  await expect(page.getByRole("listbox").getByRole("option").first()).toContainText("Cambridge");
  await search.press("ArrowDown");
  await search.press("Enter");
  await page.getByRole("link",{name:/View Streets/}).click();
  await expect(page.getByRole("heading", { name: "Cambridge, Massachusetts" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cambridge issue map", exact: true })).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Cambridge report summary" }),
  ).toBeVisible();
  await expect(page.getByText("Reporting coverage & data sources", {exact:true})).toBeVisible();
});
