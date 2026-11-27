/*
 * Browser tests for the project flow. They run against `next dev` in local click-through mode
 * (NI_DEV_LOCAL=1: a fixed test member, documents in the OS temp folder, never production data).
 * Every AI call and every outside image is answered by the test itself.
 *
 *   npx playwright test            (starts the dev server on :3000, or reuses a running one)
 */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "e2e/.results",
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "NI_DEV_LOCAL=1 npx next dev -p 3000",
    url: "http://localhost:3000/app",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
