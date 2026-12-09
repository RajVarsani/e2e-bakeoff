// spec: specs/prodlike.plan.md
// seed: seed.spec.ts
import { test, expect, urls } from "../../fixtures";

test.describe("crm", () => {
  test("C2 deny consent", async ({ data, session }) => {
    // 1. Precondition: new portal user P, signed in to the portal
    const p = await data.user("portal");
    const page = await session.portal(p);

    // Connect CRM
    await page.getByRole("button", { name: "Connect CRM" }).click({ timeout: 15_000 });

    // crm sign in
    await page.waitForURL(`${urls.crm}/**`, { timeout: 15_000 });
    await page.getByLabel("Email").fill("crm.user@example.test");
    await page.getByLabel("Password").fill("crm-pass-1");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Click Deny
    await page.getByRole("button", { name: "Deny" }).click({ timeout: 15_000 });

    // expect: Portal shows "CRM connection failed"
    await page.waitForURL(`${urls.portal}/**`, { timeout: 15_000 });
    await expect(page.getByRole("status").filter({ hasText: "CRM connection failed" })).toBeVisible({ timeout: 15_000 });

    // expect: Back at inbox, "Connect CRM" still shown
    await page.getByRole("link", { name: "Portal" }).click();
    await expect(page.getByRole("button", { name: "Connect CRM" })).toBeVisible({ timeout: 15_000 });
  });
});
