import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "/",
  server: { watch: { ignored: ["**/output/**", "**/test-results/**"] } },
  build: { sourcemap: false, rollupOptions: { input: ["index.html", "admin/index.html"] } },
});
