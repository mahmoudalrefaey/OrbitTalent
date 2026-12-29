import { expect, test } from "./support/backend";
import { seriousA11yProblems } from "./support/a11y";

const HOMES = [
  {
    path: "/job-seekers",
    door: "For job seekers",
    heading: "Know where you stand before you apply",
    title: "For job seekers · Orbit Talent",
    signUp: /\/signup\?as=candidate$/,
    choice: /I'm job hunting/,
  },
  {
    path: "/hiring-teams",
    door: "For hiring teams",
    heading: "Find the people who fit, and see why",
    title: "For hiring teams · Orbit Talent",
    signUp: /\/signup$/,
    choice: /I'm hiring/,
  },
];

test.describe("public pages", () => {
  // The marketing pages keep moving. Here they show the finished state people get when their
  // device asks for less motion: every link has to work there too. Motion is tested below.
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  for (const home of HOMES) {
    test(`the front door leads to ${home.path}, and sign-up keeps that side`, async ({ page, backend: _ }) => {
      await page.goto("/");
      await expect(page).toHaveTitle("Orbit Talent · See who fits, and why");
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Every job has two sides. Which is yours?");

      await page.getByRole("link", { name: home.door }).click();
      await expect(page).toHaveURL(home.path);
      await expect(page).toHaveTitle(home.title);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(home.heading);

      await page.getByRole("banner").getByRole("link", { name: "Get started" }).click();
      await expect(page).toHaveURL(home.signUp);
      await expect(page.getByRole("radio", { name: home.choice })).toBeChecked();

      await page.goBack();
      await expect(page.getByRole("heading", { level: 1 })).toContainText(home.heading);
      await page.goBack();
      await expect(page.getByRole("link", { name: home.door })).toBeVisible();
    });
  }

  test("on a phone, the lower half leads to hiring teams @mobile", async ({ page, backend: _ }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "For job seekers" })).toBeVisible();
    await page.getByRole("heading", { name: "I'm hiring" }).tap({ force: true });
    await expect(page).toHaveURL("/hiring-teams");
  });

  test("a side can be chosen with the keyboard alone", async ({ page, backend: _ }) => {
    await page.goto("/");
    const door = page.getByRole("link", { name: "For job seekers" });
    await expect(door).toBeVisible();
    for (let i = 0; i < 15 && !(await door.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(door).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/job-seekers");
    // The next Tab continues inside the new page, not back at the top of the header.
    await expect(page.locator("#main")).toBeFocused();
  });

  test("the header leads to sign-in", async ({ page, backend: _ }) => {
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

  for (const path of ["/signin", "/signup", "/pricing", "/forgot-password"]) {
    test(`${path} has no serious accessibility problems`, async ({ page, backend: _ }) => {
      await page.goto(path);
      await page.getByRole("heading", { level: 1 }).waitFor();
      expect(await seriousA11yProblems(page)).toEqual([]);
    });
  }

  // The layout differs on a phone, so each size gets its own scan.
  for (const path of ["/", "/job-seekers", "/hiring-teams"]) {
    for (const size of ["", " @mobile"]) {
      test(`${path} has no serious accessibility problems${size}`, async ({ page, backend: _ }) => {
        await page.goto(path);
        await page.getByRole("heading", { level: 1 }).waitFor();
        expect(await seriousA11yProblems(page)).toEqual([]);
      });
    }
  }
});

test.describe("motion on the public pages", () => {
  test("choosing a half of the front door floods into that side's page", async ({ page, backend: _ }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "For hiring teams" })).toBeVisible();
    await page.mouse.click(1200, 200);
    await expect(page).toHaveURL("/hiring-teams", { timeout: 15_000 }); // CI draws the flood without a graphics card
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Find the people who fit, and see why");
    // The colour has to clear again, or it would block every click on the new page.
    await expect(page.locator(".fixed.inset-0")).toHaveCount(0);
  });

  test("the orbit keeps turning, with no button to stop it", async ({ page, backend: _ }) => {
    await page.goto("/hiring-teams");
    await expect(page.locator(".orbit-turn").first()).toHaveCSS("animation-play-state", "running");
    await expect(page.getByRole("button", { name: /motion/i })).toHaveCount(0);
  });

  // The orbit has the same colour as the heading, and accessibility scans can't see one covering the other.
  for (const home of HOMES) {
    test(`the artwork on ${home.path} stays clear of the heading @mobile`, async ({ page, backend: _ }) => {
      await page.goto(home.path);
      const heading = page.getByRole("heading", { level: 1 });
      await heading.waitFor();
      const artwork = page.locator("main section").first().locator("svg:has(.orbit-turn)");
      const [art, text] = [await artwork.boundingBox(), await heading.boundingBox()];
      expect(art!.y + art!.height).toBeLessThanOrEqual(text!.y);
    });
  }
});
