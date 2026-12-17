import { directory } from "./directory";
import {test,expect} from '@playwright/test';
test("nearby reports show photos and use the draft description without requiring a choice", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 42.365, longitude: -71.105 });
  const issue = (id: string, description: string, lat = 42.3652, category = "Litter / public bins", status = "open") => ({
    id, public_id: id, title: id, category,
    public_point: { type: "Point", coordinates: [-71.105, lat] },
    maintenance_status: status, public_location: "Public sidewalk", first_reported_at: "2026-11-01",
    public_note: description, public_details: true,
  });
  const cases = [
    issue("Nearby bin", "Bottles beside the playground."),
    issue("Unrelated report", "Loose newspapers on the steps."),
    issue("No description", ""),
    issue("Cardboard", "Flattened cardboard."),
    issue("Pizza boxes", "Pizza boxes stacked on the curb."),
    issue("Food wrappers", "Food wrappers under a bench."),
    issue("Far away", "Bottles.", 42.4),
    issue("Fixed bin", "Bottles.", 42.365, "Litter / public bins", "verified_fixed"),
    issue("Different category", "Bottles.", 42.365, "Public graffiti"),
  ];
  let finishPotholeLookup!: () => void;
  const potholeLookup = new Promise<void>(resolve => { finishPotholeLookup = resolve; });
  await page.route("**/rest/v1/issues?*", async route => {
    if (new URL(route.request().url()).searchParams.get("category")?.includes("pothole")) {
      await potholeLookup;
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: cases });
  });
  await page.route("**/functions/v1/common-api", route => {
    const request = route.request().postDataJSON();
    if (request.action === "issue-list-photos") {
      return route.fulfill({ json: Object.fromEntries(request.public_ids.map((id: string) => [id, "/brand/common-mark.png"])) });
    }
    return route.continue();
  });
  await page.goto("/#/report");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await page.getByRole("button", { name: "No immediate emergency" }).click();
  await page.getByRole("button", { name: "Continue to photo" }).click();

  const nearby = page.getByRole("complementary", { name: "Nearby existing cases" });
  await expect(nearby.getByRole("article")).toHaveCount(6);
  await expect(nearby.getByText("Bottles beside the playground.")).toBeVisible();
  await expect(nearby.getByRole("img", { name: "Report photo for Nearby bin" })).toBeVisible();
  await expect(nearby.getByRole("img", { name: "Report photo for No description" })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search issue types" });
  await search.fill("Pothole");
  await page.getByRole("button", { name: "Pothole", exact: true }).click();
  try {
    await expect(nearby).toHaveCount(0);
  } finally {
    finishPotholeLookup();
  }
  await expect(nearby).toHaveCount(0);
  await search.fill("Litter");
  await page.getByRole("button", { name: "Litter", exact: true }).click();
  await expect(nearby.getByRole("article")).toHaveCount(6);

  await page.getByText("Add a public note").click();
  const description = page.getByRole("textbox", { name: "Note", exact: true });
  await description.fill("Bottle beside the playground.");
  await expect(nearby.getByRole("article")).toHaveCount(2);
  await expect(nearby.getByRole("article").first()).toContainText("Nearby bin");
  await expect(nearby).toContainText("No description");
  await description.clear();
  await expect(nearby.getByRole("article")).toHaveCount(6);
  await description.fill("Bottle beside the playground.");
  await page.locator("input[type=file]").first().setInputFiles("public/brand/common-mark.png");
  await page.getByRole("button", { name: "Continue to publish" }).click();
  await expect(page.getByRole("heading", { name: "Publish your report" })).toBeVisible();
});

test('home search opens a Town Commons profile with coverage below the map',async({page})=>{
 await directory(page, "Boston");
  await page.goto('/');const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect(nav.getByRole('link',{name:'Town',exact:true})).toHaveAttribute('href','#/town-commons');
 const search=page.getByRole('region',{name:'Find your town'}).getByRole('combobox');await search.fill('Boston');await page.getByRole('listbox').getByRole('option').first().click();
 await expect(page).toHaveURL(/#\/town-commons\/boston/);
 await page.getByRole('link',{name:/View Streets/}).click();
 await expect(page.getByRole('complementary',{name:'Boston report summary'})).toBeVisible();
 await expect(page.getByText('Public spaces. A shared history.',{exact:false})).toHaveCount(0);
 expect(await page.locator('.city-coverage-details').evaluate(n=>!!(document.querySelector('.city-explorer')!.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
});
