import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/backend";

test.describe("recruiter workspace", () => {
  test.beforeEach(async ({ signIn }) => {
    await signIn();
  });

  test("Today points to who needs attention", async ({ page }) => {
    const needsYou = page.getByRole("heading", { name: "Needs you" }).locator("..");
    await expect(needsYou).toContainText("1 strong or good fit is waiting for Senior Frontend Engineer");
    await page.getByRole("link", { name: "Review" }).click();
    await expect(page).toHaveURL(/\/app\/jobs\/6\/candidates/);
  });

  test("moving someone to a new stage can be undone", async ({ page, backend }) => {
    await page.goto("/app/jobs/6/candidates");
    const stage = page.getByRole("combobox", { name: "Stage for Jonas Berg" });
    await expect(stage).toHaveValue("new");

    await stage.selectOption("shortlisted");
    const toast = page.getByRole("status").filter({ hasText: "Moved Jonas to Shortlisted." });
    await expect(toast).toBeVisible();
    await expect(stage).toHaveValue("shortlisted");

    await toast.getByRole("button", { name: "Undo" }).click();
    await expect(stage).toHaveValue("new");
    expect(backend.stageChanges).toEqual([
      { id: 3, stage: "shortlisted" },
      { id: 3, stage: "new" },
    ]);
  });

  test("stage views filter the list", async ({ page }) => {
    await page.goto("/app/jobs/6/candidates");
    await page.getByRole("tab", { name: /Not moving forward/ }).click();
    await expect(page).toHaveURL(/view=closed/);
    await expect(page.getByRole("link", { name: "Lucas Moreau" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Amira Haddad" })).toHaveCount(0);
  });

  test("Insights explains the numbers in a sentence", async ({ page }) => {
    await page.goto("/app/jobs/6/insights");
    await expect(page.getByText("The biggest drop is from New to Interview scheduled: 25% move on.")).toBeVisible();
    await expect(page.getByText("2 of 4 assessed people are a strong or good fit.")).toBeVisible();
  });

  test("old tab links still work", async ({ page }) => {
    await page.goto("/app/jobs/6/skill-gaps");
    await expect(page).toHaveURL(/\/app\/jobs\/6\/insights$/);
  });

  for (const path of ["/app", "/app/jobs/6/candidates", "/app/jobs/6/insights"]) {
    test(`${path} has no serious accessibility problems`, async ({ page }) => {
      await page.goto(path);
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
    });
  }

  test("on a phone, the bottom tab bar gets you around @mobile", async ({ page }) => {
    const tabs = page.getByRole("navigation", { name: "Main" });
    await tabs.getByRole("link", { name: "Roles" }).click();
    await expect(page).toHaveURL(/\/app\/jobs$/);
    await expect(page.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible();
  });
});
