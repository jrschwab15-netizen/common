import type { Page } from "@playwright/test";

export async function directory(page: Page, name: "Boston" | "Cambridge") {
  const slug = name === "Boston" ? "boston-ma-35" : "cambridge-ma-49";
  const place = { name, slug, id: slug, municipality_type: "C", coverage: {},
    imported_at: "2026-11-01", source_version: "2026-11-01", boundary: null };
  await page.route("**/rest/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    const json = path.endsWith("/search_places") && route.request().postDataJSON().q === name
      ? [place] : path.endsWith("/municipalities") ? place : [];
    return route.fulfill({ json });
  });
}
