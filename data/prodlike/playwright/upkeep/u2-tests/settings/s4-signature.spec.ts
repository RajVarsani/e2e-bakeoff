// spec: S4 signature on rendered letter
// seed: seed.spec.ts
import { test, expect, TAG } from "../../fixtures";

test.describe("settings", () => {
  test("S4 signature on rendered letter", async ({ crew, data, session }) => {
    // 1. Precondition: new editor E; admin as E saves Signature in Settings
    const E = await data.user("editor");
    const editor = await session.admin(E);
    const portal = await session.portal(crew.pa);
    const signature = `Regards, ${TAG}-S4`;
    await editor.getByRole("link", { name: "Settings" }).click();
    const settings = editor.getByRole("form", { name: "Settings" });
    await settings.getByLabel("Signature").fill(signature);
    await settings.getByRole("button", { name: "Save settings" }).click();
    await expect(editor.getByText("Settings saved")).toBeVisible();

    // 2. E creates and publishes letter T to w-pa; portal as w-pa opens T
    const T = data.uid();
    const B = `Body for ${T}`;
    await editor.getByRole("link", { name: "Letters" }).click();
    await editor.getByRole("button", { name: "New letter" }).click();
    const form = editor.getByRole("dialog", { name: "New letter" }).getByRole("form", { name: "New letter" });
    await expect(form).toBeVisible();
    await form.getByLabel("Title").fill(T);
    await form.getByLabel("Body").fill(B);
    await form.getByLabel("Recipient").selectOption({ label: `${crew.pa.name} (${crew.pa.email})` });
    await form.getByRole("button", { name: "Save draft" }).click();

    await editor.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = editor.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Send to client" }).click();
    await expect(row.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });

    await portal.goto(portal.url());
    const inboxRow = portal.getByRole("row").filter({ hasText: T });
    await expect(inboxRow.getByRole("cell", { name: "ready", exact: true })).toBeVisible({ timeout: 15_000 });
    await inboxRow.getByRole("link", { name: T }).click();
    const content = portal.getByRole("article", { name: "Letter content" });
    await expect(content).toContainText(B);
    await expect(content).toContainText(signature);
  });
});
