// spec: A4 portal isolation
// seed: seed.spec.ts
import { test, expect, urls } from "../../fixtures";

test.describe("auth", () => {
  test("A4 portal isolation", async ({ crew, data, session }) => {
    // 1. Precondition: letter T to w-pa published and ready. Session: portal as w-pb. View inbox, then go to /letters/<id>.
    const T = data.uid();
    const letter = await data.readyLetter({ title: T, body: `Body for ${T}`, recipient: crew.pa });
    const portal = await session.portal(crew.pb);

    // expect: Inbox has no T
    await expect(portal.getByRole("heading", { name: "Inbox" })).toBeVisible({ timeout: 15_000 });
    await expect(portal.getByText(T)).toHaveCount(0);

    // expect: /letters/<id> shows "Letter not found." and no content
    await portal.goto(`${urls.portal}/letters/${letter.id}`);
    await expect(portal.getByText("Letter not found.")).toBeVisible({ timeout: 15_000 });
    await expect(portal.getByRole("article", { name: "Letter content" })).toHaveCount(0);
    await expect(portal.getByText(T)).toHaveCount(0);
  });
});
