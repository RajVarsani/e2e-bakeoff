// spec: specs/prodlike.plan.md
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("crm", () => {
  test("C3 disconnect", async ({ data, session }) => {
    // 1. Precondition: new portal user P, connected via data.crmConnect(P). Click Disconnect CRM.
    const p = await data.user("portal");
    await data.crmConnect(p);
    const page = await session.portal(p);

    await page.getByRole("button", { name: "Disconnect CRM" }).click({ timeout: 15_000 });

    // expect: "Connect CRM" shown
    await expect(page.getByRole("button", { name: "Connect CRM" })).toBeVisible({ timeout: 15_000 });

    // expect: No clients list
    await expect(page.getByRole("list", { name: "CRM clients" })).toHaveCount(0, { timeout: 15_000 });
  });
});
