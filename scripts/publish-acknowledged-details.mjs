import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await db.from("submissions")
  .select("id,issues!inner(publication_status,geo_status,public_details)")
  .eq("status", "accepted")
  .not("photo_use_acknowledged_at", "is", null)
  .or("details_review_outcome.is.null,details_review_outcome.neq.withheld")
  .eq("issues.publication_status", "published")
  .eq("issues.geo_status", "reported_unverified")
  .eq("issues.public_details", false)
  .order("id")
  .limit(40);
if (error) throw error;

let failed = 0;
for (const report of data) {
  const response = await fetch(new URL("/functions/v1/common-api", url), {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "publish-acknowledged-details", id: report.id }),
  });
  if (!response.ok) {
    failed++;
    console.error(`Could not publish report ${report.id} (HTTP ${response.status}).`);
  }
}
console.log(`Published details for ${data.length - failed} reports.`);
if (failed) process.exitCode = 1;
