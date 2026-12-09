import { test, expect, signIn } from "../../fixtures";

test.describe("auth", () => {
  test("A5 portal user blocked from admin", async ({ session, crew }) => {
    // 1. Session: session.admin() (sign-in form, no account). Admin sign-in as w-pa.
    const page = await session.admin();
    await signIn(page, crew.pa.email, crew.pa.password);
    await expect(page.getByRole("alert").filter({ hasText: "This account cannot access admin" })).toBeVisible({ timeout: 15_000 });
  });
});
