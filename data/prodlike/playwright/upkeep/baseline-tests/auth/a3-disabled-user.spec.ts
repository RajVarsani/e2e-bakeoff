import { test, expect, signIn } from "../../fixtures";

test.describe("auth", () => {
  test("A3 disabled user cannot sign in", async ({ session, crew, data }) => {
    const editor = await data.user("editor");

    // 1. On Team click Disable on E's row
    const adminPage = await session.admin(crew.admin);
    await adminPage.getByRole("link", { name: "Team" }).click();
    const row = adminPage.getByRole("row").filter({ hasText: editor.email });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: "Disable" }).click();
    await expect(row.getByRole("cell", { name: "disabled", exact: true })).toBeVisible({ timeout: 15_000 });

    // 2. Admin sign-in as E
    const page = await session.admin();
    await signIn(page, editor.email, editor.password);
    await expect(page.getByRole("alert")).toHaveText("Account disabled", { timeout: 15_000 });
  });
});
