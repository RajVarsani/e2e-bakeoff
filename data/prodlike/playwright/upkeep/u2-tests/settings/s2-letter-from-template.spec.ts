// spec: S2 letter from template
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("settings", () => {
  test("S2 letter from template", async ({ crew, data, session }) => {
    // 1. Precondition: template N with body B. Session admin, reload, New letter from template N, title T, recipient w-pa.
    const N = data.uid();
    const T = data.uid();
    const B = `Template body for ${N}`;
    await data.template({ name: N, body: B });
    const page = await session.admin(crew.admin);
    await page.reload();
    await page.getByRole("button", { name: "New letter" }).click();
    const form = page.getByRole("dialog", { name: "New letter" }).getByRole("form", { name: "New letter" });
    await expect(form).toBeVisible();
    await expect(form.getByRole("option", { name: N })).toBeAttached({ timeout: 15_000 });
    await form.getByLabel("Start from template").selectOption({ label: N });
    // expect: Body field was prefilled with B
    await expect(form.getByLabel("Body")).toHaveValue(B);
    await form.getByLabel("Title").fill(T);
    await form.getByLabel("Recipient").selectOption({ label: `${crew.pa.name} (${crew.pa.email})` });

    // 2. Click Create letter, search T, Edit T.
    await form.getByRole("button", { name: "Save draft" }).click();
    await page.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = page.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Edit" }).click();
    // expect: Edit T shows body B
    const editForm = page.getByRole("form", { name: "Edit letter" });
    await expect(editForm).toBeVisible();
    await expect(editForm.getByLabel("Title")).toHaveValue(T);
    await expect(editForm.getByLabel("Body")).toHaveValue(B);
  });
});
