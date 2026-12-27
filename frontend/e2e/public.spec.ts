import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/backend";

test.describe("public pages", () => {
  test("landing page leads to sign-up and sign-in", async ({ page, backend: _ }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/OrbitTalent/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find the people who fit, and see why.");

    await page.getByRole("link", { name: "Get started" }).first().click();
    await expect(page).toHaveURL(/\/signup$/);
    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("unknown addresses get a friendly 404", async ({ page, backend: _ }) => {
    await page.goto("/no-such-page");
    await expect(page.getByRole("heading", { name: "Lost in orbit" })).toBeVisible();
  });

  test("signed-out visitors are sent to sign in", async ({ page, backend: _ }) => {
    await page.goto("/app/jobs/6/candidates");
    await expect(page).toHaveURL(/\/signin$/);
  });

  for (const path of ["/", "/signin", "/signup", "/pricing"]) {
    test(`${path} has no serious accessibility problems`, async ({ page, backend: _ }) => {
      await page.goto(path);
      await page.getByRole("heading", { level: 1 }).waitFor();
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
    });
  }
});
