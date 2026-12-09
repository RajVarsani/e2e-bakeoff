// spec: settings plan S3
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("settings", () => {
  test("S3 edit and delete template", async ({ crew, data, session }) => {
    // 1. Precondition: template N. Session admin; Templates: Edit N, rename to N2, save.
    const N = data.uid();
    const N2 = data.uid();
    await data.template({ name: N, body: `Body for ${N}` });
    const page = await session.admin(crew.admin);
    await page.getByRole("link", { name: "Templates" }).click();

    const rowN = page.getByRole("row").filter({ hasText: N });
    await expect(rowN).toBeVisible({ timeout: 15_000 });
    await rowN.getByRole("button", { name: "Edit" }).click();
    const editForm = page.getByRole("form", { name: "Edit template" });
    await editForm.getByLabel("Name").fill(N2);
    await editForm.getByRole("button", { name: "Save changes" }).click();

    // expect: N2 listed after edit
    const rowN2 = page.getByRole("row").filter({ hasText: N2 });
    await expect(rowN2).toBeVisible({ timeout: 15_000 });

    // 2. Delete N2, confirm.
    await rowN2.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog", { name: "Delete template?" }).getByRole("button", { name: "Delete" }).click();

    // expect: neither N nor N2 listed
    await expect(rowN2).toHaveCount(0, { timeout: 15_000 });
    await expect(rowN).toHaveCount(0);
  });
});
