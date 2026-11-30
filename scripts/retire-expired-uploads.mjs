import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { error: collectError } = await db.rpc("collect_expired_uploads");
if (collectError) throw collectError;

const { data, error } = await db.from("expired_upload_objects").select("path")
  .lte("remove_after", new Date().toISOString()).order("remove_after").limit(100);
if (error) throw error;
const paths = data.map(row => row.path);
if (paths.length) {
  const removal = await db.storage.from("originals").remove(paths);
  if (removal.error) throw removal.error;
  const acknowledged = await db.from("expired_upload_objects").delete().in("path", paths);
  if (acknowledged.error) throw acknowledged.error;
}
console.log(`Processed ${paths.length} expired upload objects.`);
