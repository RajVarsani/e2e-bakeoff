// spec: settings plan S1
// seed: seed.spec.ts
import { test, expect } from "../../fixtures";

test.describe("settings", () => {
  test("S1 create template", async ({ crew, data, session }) => {
    // 1. Session: session.admin(crew.admin). Templates, add name N body B (Save template).
    const page = await session.admin(crew.admin);
    const N = data.uid();
    const firstLine = `Dear client, ${N}`;
    const B = `${firstLine}\nSecond line of the template`;

    await page.getByRole("link", { name: "Templates" }).click();
    const form = page.getByRole("form", { name: "New template" });
    await form.getByLabel("Name").fill(N);
    await form.getByLabel("Body").fill(B);
    await form.getByRole("button", { name: "Save template" }).click();

    // expect: N listed with B's first line
    const row = page.getByRole("row").filter({ hasText: N });
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText(firstLine);
  });
});
