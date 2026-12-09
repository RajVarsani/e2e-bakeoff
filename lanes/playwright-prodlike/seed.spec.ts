import { test, expect, signIn, urls } from "./fixtures";

// Seed for the Playwright test agents: this worker's users exist (crew fixture); admin signed in as w-admin.
test("seed", async ({ page, crew }) => {
  await page.goto(urls.admin);
  await signIn(page, crew.admin.email, crew.admin.password);
  await expect(page.getByRole("heading", { name: "Letters Admin" })).toBeVisible();
});
