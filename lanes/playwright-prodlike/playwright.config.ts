import { defineConfig, devices } from "@playwright/test";

const groups = ["letters", "crm", "auth", "settings"] as const;
const ci = !!process.env.CI;
// Harness sets E2E_RUN_ID; default one for ad-hoc runs (workers inherit it).
process.env.E2E_RUN_ID ||= `playwright-local-${Date.now().toString(36)}`;

export default defineConfig({
  fullyParallel: true,
  forbidOnly: ci,
  retries: Number(process.env.PW_RETRIES ?? 0),
  workers: Number(process.env.E2E_WORKERS || 1),
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["./reporter.ts"], ["html", { open: "never" }]],
  globalTeardown: "./global-teardown.ts",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 15_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    ...groups.map((g) => ({ name: g, testDir: `./tests/${g}` })),
    // only for the Playwright test agents (planner/generator/healer)
    ...(process.env.PW_SEED ? [{ name: "seed", testDir: ".", testMatch: "seed.spec.ts" }] : []),
  ],
});
