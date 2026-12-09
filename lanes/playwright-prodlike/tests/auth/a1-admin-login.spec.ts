import { test, expect, signIn } from "../../fixtures";

test.describe("auth", () => {
  test("A1 admin login negative then positive", async ({ session, crew }) => {
    // 1. Session: session.admin() (sign-in form, no account). Sign in as w-admin with a wrong password.
    const page = await session.admin();
    await signIn(page, crew.admin.email, "wrong-password-xyz");
    await expect(page.getByRole("alert").filter({ hasText: "Invalid email or password" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("form", { name: "Sign in" })).toBeVisible();

    // 2. Sign in as w-admin with the right password.
    await signIn(page, crew.admin.email, crew.admin.password);
    await expect(page.getByRole("heading", { name: "Letters Admin" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(crew.admin.name).first()).toBeVisible();
  });
});
