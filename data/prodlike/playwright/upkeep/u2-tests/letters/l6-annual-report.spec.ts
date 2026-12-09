// spec: L6 annual report (long pole)
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("letters", () => {
  test("L6 annual report", async ({ crew, data, session }) => {
    test.setTimeout(120_000);
    test.slow();

    // 1. Sessions, create annual report T with body B to w-pa, click Generate.
    const admin = await session.admin(crew.admin);
    const portal = await session.portal(crew.pa);
    const T = data.uid();
    const B = `Body for ${T}`;
    await admin.getByRole("button", { name: "New letter" }).click();
    const form = admin.getByRole("dialog", { name: "New letter" }).getByRole("form", { name: "New letter" });
    await expect(form).toBeVisible();
    await form.getByLabel("Type").selectOption({ label: "Annual report" });
    await form.getByLabel("Title").fill(T);
    await form.getByLabel("Body").fill(B);
    await form.getByLabel("Recipient").selectOption({ label: `${crew.pa.name} (${crew.pa.email})` });
    await form.getByRole("button", { name: "Save draft" }).click();

    await admin.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = admin.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Generate" }).click();
    await expect(row.getByRole("cell", { name: "rendering", exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(row.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 60_000 });

    // 2. Portal as w-pa: open T.
    await portal.reload();
    const inboxRow = portal.getByRole("row").filter({ hasText: T });
    await expect(inboxRow.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });
    await inboxRow.getByRole("link", { name: T }).click();
    const content = portal.getByRole("article", { name: "Letter content" });
    await expect(content).toContainText(`Annual report for ${crew.pa.name}`);
    await expect(content).toContainText(B);
  });
});
