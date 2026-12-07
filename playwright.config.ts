import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  use: {
    channel: process.env.COMMON_E2E_CHROME_CHANNEL,
    baseURL: process.env.COMMON_E2E_SERVER || "http://127.0.0.1:5173",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: {
        ...devices["iPhone 13"],
        defaultBrowserType: process.env.COMMON_E2E_WEBKIT === "1" ? "webkit" : "chromium",
        ...(process.env.COMMON_E2E_WEBKIT === "1" ? {channel:undefined} : {}),
      },
    },
  ],
  webServer: process.env.COMMON_E2E_SERVER
    ? undefined
    : {
        command: "node node_modules/vite/bin/vite.js --host 127.0.0.1",
        url: "http://127.0.0.1:5173",
        reuseExistingServer: true,
      },
});
