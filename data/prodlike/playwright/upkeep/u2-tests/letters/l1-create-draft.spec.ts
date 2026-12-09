// spec: L1 create draft
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("letters", () => {
  test("L1 create draft", async ({ crew, data, session }) => {
    // 1. Session: session.admin(crew.admin). T = data.uid(). Admin creates letter title T, recipient w-pa via New letter form.
    const page = await session.admin(crew.admin);
    const T = data.uid();
    await page.getByRole("button", { name: "New letter" }).click();
    const form = page.getByRole("dialog", { name: "New letter" }).getByRole("form", { name: "New letter" });
    await expect(form).toBeVisible();
    await form.getByLabel("Title").fill(T);
    await form.getByLabel("Body").fill(`Body for ${T}`);
    await form.getByLabel("Recipient").selectOption({ label: `${crew.pa.name} (${crew.pa.email})` });
    await form.getByRole("button", { name: "Save draft" }).click();

    // 2. Type T into Search letters.
    await page.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = page.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await expect(row.getByRole("cell", { name: "draft", exact: true })).toBeVisible();
    await expect(row.getByRole("cell", { name: crew.pa.name })).toBeVisible();
  });
});
