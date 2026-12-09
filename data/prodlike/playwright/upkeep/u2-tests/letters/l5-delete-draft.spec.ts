// spec: L5 delete draft
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("letters", () => {
  test("L5 delete draft", async ({ crew, data, session }) => {
    // 1. Session: session.admin(crew.admin). Precondition via data.letter: draft T. Admin searches T, clicks Delete on T, dialog "Delete letter?" appears, confirm Delete.
    const T = data.uid();
    await data.letter({ title: T, body: `Body for ${T}`, recipient: crew.pa });
    const page = await session.admin(crew.admin);
    await page.getByRole("searchbox", { name: "Search letters" }).fill(T);
    const row = page.getByRole("row").filter({ hasText: T });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    await row.getByRole("button", { name: "Delete" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete letter?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    // 2. Search T.
    await page.getByRole("searchbox", { name: "Search letters" }).fill(T);
    await expect(page.getByText("No letters match.")).toBeVisible({ timeout: 15_000 });
  });
});
