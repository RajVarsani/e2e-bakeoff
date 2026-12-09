// spec: specs/prodlike.plan.md
// seed: seed.spec.ts
import { test, expect, urls } from "../../fixtures";

test.describe("crm", () => {
  test("C1 connect via OAuth", async ({ data, session }) => {
    // 1. Precondition: new portal user P, signed in to the portal
    const p = await data.user("portal");
    const page = await session.portal(p);

    // The session helper already navigated to the portal, so seed with its origin.
    const origins: string[] = [new URL(page.url()).origin];
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame()) return;
      let origin: string;
      try {
        origin = new URL(frame.url()).origin;
      } catch {
        return;
      }
      if (origin === "null" || origins[origins.length - 1] === origin) return;
      origins.push(origin);
    });

    // Click Connect CRM
    await page.getByRole("button", { name: "Connect CRM" }).click({ timeout: 15_000 });

    // On crm sign in
    await page.waitForURL(`${urls.crm}/**`, { timeout: 15_000 });
    await page.getByLabel("Email").fill("crm.user@example.test");
    await page.getByLabel("Password").fill("crm-pass-1");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Click Allow
    await page.getByRole("button", { name: "Allow" }).click({ timeout: 15_000 });

    // expect: back on portal origin
    await page.waitForURL(`${urls.portal}/**`, { timeout: 15_000 });
    expect(new URL(page.url()).origin).toBe(new URL(urls.portal).origin);

    // expect: "CRM connected" shown
    await expect(page.getByRole("status").filter({ hasText: "CRM connected" })).toBeVisible({ timeout: 15_000 });

    // expect: clients list has Jordan Lee, Sam Patel, Riley Chen
    const clients = page.getByRole("list", { name: "CRM clients" });
    await expect(clients.getByRole("listitem").filter({ hasText: "Jordan Lee" })).toBeVisible({ timeout: 15_000 });
    await expect(clients.getByRole("listitem").filter({ hasText: "Sam Patel" })).toBeVisible({ timeout: 15_000 });
    await expect(clients.getByRole("listitem").filter({ hasText: "Riley Chen" })).toBeVisible({ timeout: 15_000 });

    // expect: origins visited in order portal, crm, portal
    expect(origins).toEqual([urls.portal, urls.crm, urls.portal].map((u) => new URL(u).origin));
  });
});
