import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const define: Record<string, string> = {"import.meta.env.VITE_STATIC_RECORDS":JSON.stringify(loadEnv(mode,".","CIVIC_PRERENDER").CIVIC_PRERENDER==="1")};
  if (mode === "staging") {
    const env = loadEnv(mode, ".", "STAGING_");
    const url = new URL(env.STAGING_SUPABASE_URL);
    if (url.hostname === "mtllkwmmuqmipavnxqpd.supabase.co" || !env.STAGING_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"))
      throw new Error("Use a separate staging project and publishable key.");
    define["import.meta.env.VITE_SUPABASE_URL"] = JSON.stringify(url.origin);
    define["import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY"] = JSON.stringify(env.STAGING_SUPABASE_PUBLISHABLE_KEY);
  }
  return {
  define,
  plugins: [react()],
  base: "/",
  server: { watch: { ignored: ["**/output/**", "**/test-results/**"] } },
  build: { sourcemap: false, rollupOptions: { input: ["index.html", "admin/index.html"] } },
  };
});
