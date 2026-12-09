// spec: L4 merge field failure
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("letters", () => {
  test("L4 merge field failure", async ({ crew, data, session }) => {
    // 1. Sessions: session.admin(crew.admin), session.portal(crew.pa). Create letter T body `Hello {{client.missing}}` to w-pa (UI), click Publish.
    const admin = await session.admin(crew.admin);
    const portal = await session.portal(crew.pa);
    const T = data.uid();
    await admin.getByRole("button", { name: "New letter" }).click();
    const form = admin.getByRole("dialog", { name: "New letter" }).getByRole("form", { name: "New letter" });
    await expect(form).toBeVisible();
    await form.getByLabel("Title").fill(T);
    await form.getByLabel("Body").fill("Hello {{client.missing}}");
    await form.getByLabel("Recipient").selectOption({ label: `${crew.pa.name} (${crew.pa.email})` });
    await form.getByRole("button", { name: "Save draft" }).click();

    await admin.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = admin.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Send to client" }).click();
    // expect: Row ends failed, shows the error and a Retry button
    await expect(row.getByRole("cell", { name: /^failed/ })).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText("Unknown merge field: {{client.missing}}");
    await expect(row.getByRole("button", { name: "Retry" })).toBeVisible();

    // 2. Portal as w-pa: view inbox.
    await portal.goto(portal.url());
    const inboxRow = portal.getByRole("row").filter({ hasText: T });
    await expect(inboxRow.getByRole("cell", { name: "failed", exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(inboxRow.getByRole("link", { name: T })).toHaveCount(0);
  });
});
