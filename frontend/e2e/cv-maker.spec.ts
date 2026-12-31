import type { Page } from "@playwright/test";
import { seriousA11yProblems } from "./support/a11y";
import { EMPTY_PROFILE, JOB_SEEKER, MY_CV, expect, test } from "./support/backend";

const DESIGN = "/me/cvs/new?step=design";
const pages = (page: Page) => page.getByRole("img", { name: "Your CV, page 1 of 1" });
async function pick(page: Page, name: string | RegExp) {
  const radio = page.getByRole("radio", { name });
  // To the middle, away from the bars at the bottom of a phone.
  await radio.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await radio.check({ force: true });
}
const ready = (page: Page) => expect(page.getByText("1 page", { exact: true })).toBeVisible();

async function looksRight(page: Page) {
  await page.evaluate(() => scrollTo(0, 0)); // the top bar covers half of whatever is under its edge
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
    await page.waitForTimeout(400); // colours fade in
    expect(await seriousA11yProblems(page)).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

test("a CV is made from choices, seen, downloaded and saved", async ({ page, signIn, backend }) => {
  test.slow();
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs");
  await page.getByRole("link", { name: "Make my CV" }).click();
  await expect(page).toHaveURL("/me/cvs/new");
  await page.getByRole("button", { name: "Step 7: Design" }).click();
  await ready(page);
  expect(backend.previews).toEqual([{ design: "modern", colour: "navy", lang: "en", hide: [], personal: [] }]);

  await pick(page, /^Classic/);
  await pick(page, "Green");
  await pick(page, /Arabic/);
  await page.getByRole("switch", { name: "Phone" }).click();
  await page.getByRole("switch", { name: "Skills" }).click();
  await page.getByRole("switch", { name: "Birth date" }).click();
  await page.getByRole("button", { name: /^Work: All 3 included/ }).click();
  await page.getByRole("checkbox", { name: /^Junior Developer/ }).uncheck();
  await expect(page.getByRole("button", { name: /^Work: 2 of 3 included/ })).toBeVisible();
  const chosen = { design: "classic", colour: "green", lang: "ar", hide: ["phone", "skills", "work:b"], personal: ["birth"] };
  await expect.poll(() => backend.previews.at(-1)).toEqual(chosen);
  await expect(pages(page)).toBeVisible();
  await looksRight(page);

  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect((await file).suggestedFilename()).toBe("عمر - CV.pdf");
  expect(backend.downloads).toEqual([chosen]);

  await page.getByRole("button", { name: "Save to My CVs" }).click();
  await expect(page).toHaveURL("/me/cvs");
  await expect(page.getByText("Classic CV is in My CVs.")).toBeVisible();
  await looksRight(page);

  await page.getByRole("link", { name: "Make a new version of Classic CV" }).click();
  await expect(page.getByRole("radio", { name: /^Classic/ })).toBeChecked();
  await expect(page.getByRole("switch", { name: "Phone" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "Birth date" })).toBeChecked();
});

test("on a phone the choices and the CV take turns @mobile", async ({ page, signIn, backend }) => {
  test.slow();
  await signIn(JOB_SEEKER);
  await page.goto(DESIGN);
  await expect(page.getByRole("button", { name: "Save to My CVs" })).toBeHidden();
  await looksRight(page);
  await pick(page, /^Tech/);
  await page.getByRole("button", { name: "See my CV" }).click();
  await expect(pages(page)).toBeVisible();
  await expect.poll(() => backend.previews.at(-1)?.design).toBe("tech");
  await looksRight(page);
  await page.getByRole("button", { name: "Change my choices" }).click();
  await expect(page.getByRole("radio", { name: /^Tech/ })).toBeChecked();
  await page.getByRole("button", { name: "See my CV" }).click();
  await page.getByRole("button", { name: "Save to My CVs" }).click();
  await expect(page.getByText("Tech CV", { exact: true })).toBeVisible();
  await looksRight(page);
});

test("the keyboard moves through designs and colours", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.goto(DESIGN);
  await page.getByRole("radio", { name: /^Modern/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /^Classic/ })).toBeChecked();
  await page.getByRole("radio", { name: "Navy" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Black" })).toBeChecked();
  await page.getByRole("switch", { name: "Summary" }).focus();
  await page.keyboard.press("Space");
  await expect.poll(() => backend.previews.at(-1)).toEqual({ design: "classic", colour: "black", lang: "en", hide: ["summary"], personal: [] });
});

test("choices stay while someone goes to an earlier step and back", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await page.goto(DESIGN);
  await pick(page, /^Graduate/);
  await page.getByRole("button", { name: "Step 2: Work" }).click();
  await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();
  await page.getByRole("button", { name: "Step 7: Design" }).click();
  await expect(page.getByRole("radio", { name: /^Graduate/ })).toBeChecked();
});

for (const size of ["", " @mobile"]) {
  test(`a thin profile says what to add, with a way there${size}`, async ({ page, signIn, backend }) => {
    backend.maker = { ...backend.maker, missing: ["history", "more"] };
    await signIn(JOB_SEEKER);
    await page.goto(DESIGN);
    await expect(page.getByRole("heading", { name: "Your CV needs a bit more first" })).toBeVisible();
    await looksRight(page);
    expect(backend.previews).toEqual([]);
    await page.getByRole("button", { name: "Add your work" }).click();
    await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();
  });
}

test("a busy server is explained and can be tried again, and refused saves say why", async ({ page, signIn, backend }) => {
  backend.previewFails = true;
  backend.leftOut = ["🚀"];
  backend.saveRefused = "You have 10 CVs, which is the most you can keep. Delete one first.";
  await signIn(JOB_SEEKER);
  await page.goto(DESIGN);
  await expect(page.getByText("A lot of CVs are being made right now.")).toBeVisible();
  backend.previewFails = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(pages(page)).toBeVisible();
  await expect(page.getByText("Some characters can't be printed")).toBeVisible();
  await page.getByRole("button", { name: "Save to My CVs" }).click();
  await expect(page.getByText("You have 10 CVs")).toBeVisible();
  await expect(page).toHaveURL(DESIGN);
});

test("Home, Profile and My CVs lead here, and only a made CV has a new version", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  for (const path of ["/me", "/me/cvs"]) {
    await page.goto(path);
    // Two equal ways: the same size, side by side.
    const [make, upload] = await Promise.all(
      ["Make a new CV", "Upload the CV you have"].map((name) => page.getByRole("region", { name, exact: true }).boundingBox())
    );
    expect(Math.abs(make!.width - upload!.width)).toBeLessThanOrEqual(1);
    expect(make!.height).toBe(upload!.height);
    expect(make!.y).toBe(upload!.y);
    await expect(page.getByRole("button", { name: "Upload my CV" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Make my CV" })).toHaveAttribute("href", "/me/cvs/new");
    await looksRight(page);
  }
  await page.goto("/me/profile");
  await expect(page.getByRole("button", { name: "Start with my CV" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Make a new CV" })).toHaveAttribute("href", "/me/cvs/new");
  backend.profile = { ...EMPTY_PROFILE, skills: { ...EMPTY_PROFILE.skills, skills: ["Python"] } };
  await page.reload();
  await expect(page.getByRole("link", { name: "Make a CV" })).toHaveAttribute("href", "/me/cvs/new");
  backend.cvs = [MY_CV];
  await page.goto("/me/cvs");
  await expect(page.getByText("Backend CV")).toBeVisible();
  await expect(page.getByRole("link", { name: /Make a new version/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Upload a CV" })).toBeVisible();
});

for (const layout of ["side", "top", "slim", "floating"]) {
  test(`${layout} layout: the choices and the CV fit side by side and on a tablet`, async ({ page, signIn }) => {
    await signIn(JOB_SEEKER);
    await page.evaluate((l) => localStorage.setItem("orbittalent-layout", l), layout);
    for (const width of [1440, 1100, 820]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/me/cvs/new");
      await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await page.goto(DESIGN);
      if (width < 1024) await page.getByRole("button", { name: "See my CV" }).click();
      await expect(pages(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      expect(await seriousA11yProblems(page)).toEqual([]);
    }
  });
}
