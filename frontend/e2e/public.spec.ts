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

  // What phones show with the address bar open: a small one, a common one and a tall one.
  for (const [width, height] of [[375, 548], [390, 664], [412, 780]]) {
    test(`both choices fit a ${width}×${height} screen, clear of the orbit @mobile`, async ({ page, backend: _ }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.getByRole("link", { name: "For hiring teams" })).toBeInViewport({ ratio: 1 });

      const front = page.locator('main [role="presentation"]');
      const door = (title: string) => front.getByRole("heading", { name: title }).locator("..").boundingBox();
      // Again until it holds: the headings are taller until the web font has arrived.
      await expect(async () => {
        const [top, bottom] = [await door("I'm looking for a job"), await door("I'm hiring")];
        const ring = await front.locator("span.rounded-full.border").first().boundingBox();
        const pill = await front.locator(".on-paper").first().boundingBox();
        const centre = ring!.y + ring!.height / 2;
        const reach = ring!.width / 2 + pill!.height / 2;
        expect(centre - reach).toBeGreaterThanOrEqual(top!.y + top!.height);
        expect(centre + reach).toBeLessThanOrEqual(bottom!.y);
      }).toPass({ timeout: 10_000 });
    });
  }

  // Chrome on iPhones changes every viewport unit, svh too, while its bars hide and show.
  test("the orbit keeps its size while a phone's bars hide and show @mobile", async ({ page, backend: _ }) => {
    const shown = { width: 414, height: 726 };
    const hidden = { width: 414, height: 816 };
    const front = page.locator('main [role="presentation"]');
    const sizes = () => front.evaluate((el) => [el, el.querySelector("span.rounded-full.border")!].map((e) => e.getBoundingClientRect().height));
    // Two frames, so that the page has reacted to the new size.
    const resize = async (size: typeof shown) => {
      await page.setViewportSize(size);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    };

    // Opened with the bars hidden: once they show, the page fits what is left, and stays that size.
    await page.setViewportSize(hidden);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "For hiring teams" })).toBeVisible();
    await resize(shown);
    await expect(page.getByRole("link", { name: "For hiring teams" })).toBeInViewport({ ratio: 1 });
    const before = await sizes();
    await resize(hidden);
    expect(await sizes()).toEqual(before);
    await resize(shown);
    expect(await sizes()).toEqual(before);

    // Turning the phone is a real change of size.
    await resize({ width: 816, height: 414 });
    await expect.poll(sizes).not.toEqual(before);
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

  test("About us opens from the header and the footer, and leads to both sides", async ({ page, backend: _ }) => {
    for (const part of ["banner", "contentinfo"] as const) {
      await page.goto("/pricing");
      await page.getByRole(part).getByRole("link", { name: "About us" }).click();
      await expect(page).toHaveURL("/about");
      await expect(page).toHaveTitle("About us · Orbit Talent");
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Both sides deserve to know why");
    }
    await expect(page.getByText("are examples")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link", { name: "hello@orbit-talent.com" })).toHaveAttribute("href", "mailto:hello@orbit-talent.com");
    await page.getByRole("main").getByRole("link", { name: "I'm hiring" }).click();
    await expect(page).toHaveURL("/hiring-teams");
    await page.goBack();
    await page.getByRole("main").getByRole("link", { name: "I'm looking for a job" }).click();
    await expect(page).toHaveURL("/job-seekers");
  });

  test("About us shows the founder, and says it's for everyone", async ({ page, backend: _ }) => {
    await page.goto("/about");
    const photo = page.getByRole("img", { name: "Mahmoud Refaey, founder of Orbit Talent" });
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByRole("heading", { name: "Mahmoud Refaey" })).toBeVisible();
    const linkedIn = page.getByRole("link", { name: /LinkedIn/ });
    await expect(linkedIn).toHaveAttribute("href", "https://www.linkedin.com/in/mahmoudmalrefaey");
    await expect(linkedIn).toHaveAttribute("target", "_blank");
    await expect(page.getByText("It's for everyone")).toBeVisible();
    await expect(page.getByText(/Egypt|Gulf/)).toHaveCount(0);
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
  for (const path of ["/", "/job-seekers", "/hiring-teams", "/about"]) {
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
