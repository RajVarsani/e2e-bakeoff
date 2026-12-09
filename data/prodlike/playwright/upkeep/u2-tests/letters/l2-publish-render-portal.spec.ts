// spec: L2 publish, render, portal
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("letters", () => {
  test("L2 publish, render, portal", async ({ crew, data, session }) => {
    // 1. Sessions: session.admin(crew.admin), session.portal(crew.pa). Create letter T body B to w-pa (UI), search T, click Publish.
    const admin = await session.admin(crew.admin);
    const portal = await session.portal(crew.pa);
    const T = data.uid();
    const B = `Body for ${T}`;
    await admin.getByRole("button", { name: "New letter" }).click();
    const form = admin.getByRole("dialog", { name: "New letter" }).getByRole("form", { name: "New letter" });
    await expect(form).toBeVisible();
    await form.getByLabel("Title").fill(T);
    await form.getByLabel("Body").fill(B);
    await form.getByLabel("Recipient").selectOption({ label: `${crew.pa.name} (${crew.pa.email})` });
    await form.getByRole("button", { name: "Save draft" }).click();

    await admin.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = admin.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Send to client" }).click();
    await expect(row.getByRole("cell", { name: "rendering", exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(row.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });

    // 2. Portal as w-pa: find inbox row T, open it.
    await portal.goto(portal.url());
    const inboxRow = portal.getByRole("row").filter({ hasText: T });
    await expect(inboxRow.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });
    await inboxRow.getByRole("link", { name: T }).click();
    await expect(portal.getByRole("article", { name: "Letter content" })).toContainText(B);
  });
});
