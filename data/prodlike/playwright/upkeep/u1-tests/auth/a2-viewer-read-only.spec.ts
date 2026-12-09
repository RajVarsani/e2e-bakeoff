import { test, expect, signIn } from "../../fixtures";

test.describe("auth", () => {
  test("A2 viewer is read-only", async ({ session, crew, data }) => {
    const name = data.uid("viewer");
    const email = `${data.uid()}@e2e.example.test`.toLowerCase();
    const password = "pw-viewer-1";

    // 1. w-admin opens Team, fills Add user (name, email, role Viewer, password), clicks Add user.
    const page = await session.admin(crew.admin);
    await page.getByRole("link", { name: "Team" }).click();
    const form = page.getByRole("form", { name: "Add user" });
    await form.getByLabel("Name").fill(name);
    await form.getByLabel("Email").fill(email);
    await form.getByLabel("Role").selectOption("viewer");
    await form.getByLabel("Password").fill(password);
    await form.getByRole("button", { name: "Add user" }).click();
    const row = page.getByRole("row").filter({ hasText: email });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row.getByRole("cell", { name: "viewer", exact: true })).toBeVisible();

    // 2. Click Sign out, sign in as the viewer.
    await page.getByRole("button", { name: "Sign out" }).click();
    await signIn(page, email, password);
    // Sign-in keeps the /team URL, which a viewer cannot access; go to Letters.
    await page.getByRole("link", { name: "Letters" }).click();
    await expect(page.getByText("You have read-only access.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send to client" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Team" })).toHaveCount(0);
  });
});
