// spec: L3 edit published
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("letters", () => {
  test("L3 edit published", async ({ crew, data, session }) => {
    // 1. Sessions, precondition and admin edit
    const admin = await session.admin(crew.admin);
    const portal = await session.portal(crew.pa);
    const T = data.uid();
    const B1 = `Body one ${data.uid("b1")}`;
    const B2 = `Body two ${data.uid("b2")}`;
    await data.readyLetter({ title: T, body: B1, recipient: crew.pa });

    await admin.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = admin.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await expect(row.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: "Edit" }).click();

    const form = admin.getByRole("form", { name: "Edit letter" });
    await expect(form).toBeVisible();
    await form.getByLabel("Body").fill(B2);
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(row.getByRole("cell", { name: "rendering", exact: true })).toBeVisible({ timeout: 15_000 });

    // expect: row returns to ready after the edit
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await expect(row.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });

    // 2. Portal as w-pa: open letter T
    await portal.reload();
    await portal.getByRole("link", { name: T }).click();
    await expect(portal.getByRole("heading", { name: T })).toBeVisible({ timeout: 15_000 });
    const content = portal.getByRole("article", { name: "Letter content" });
    await expect(content).toContainText(B2, { timeout: 15_000 });
    await expect(content).not.toContainText(B1);
  });
});
