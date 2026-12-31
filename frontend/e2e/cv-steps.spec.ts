import type { Page } from "@playwright/test";
import { PRIVACY_VERSION } from "../src/lib/privacy";
import { seriousA11yProblems } from "./support/a11y";
import { EMPTY_PROFILE, JOB_SEEKER, expect, test, type MockBackend } from "./support/backend";

const ROUGH = "i was answering customers and solve problems";
const BETTER = "Answered customers and solved their problems";
const job = (details = ROUGH) => ({ id: "a", type: "" as const, title: "Support Agent", company: "Nile Pay", place: "", start: "2022-01", end: "", now: true, details });
const step = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^Step \\d: ${name}`) });
const part = (page: Page, name: string) => page.getByRole("article", { name, exact: true });

function withWork(backend: MockBackend) {
  backend.profile = { ...structuredClone(EMPTY_PROFILE), work: [job()] };
  backend.better = { "work:a": BETTER };
}

async function looksRight(page: Page) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
    await page.waitForTimeout(400); // colours fade in
    expect(await seriousA11yProblems(page)).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

for (const size of ["", " @mobile"]) {
  test(`someone new goes from Home to a finished CV with better words${size}`, async ({ page, signIn, backend }) => {
    test.slow();
    await signIn(JOB_SEEKER);
    await page.getByRole("link", { name: "Make my CV" }).click();
    await page.getByLabel("Headline").fill("Support Agent");
    await page.getByLabel("Tell us about yourself").fill("i like helping people");
    await looksRight(page);
    await page.getByRole("button", { name: "Next: Work" }).click();
    await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();
    expect(backend.profile.about).toMatchObject({ headline: "Support Agent", summary: "i like helping people" });

    await page.getByRole("button", { name: "Add a job" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Job title").fill("Support Agent");
    await dialog.getByLabel("What did you do there?").fill(ROUGH);
    await dialog.getByRole("button", { name: "Save job" }).click();
    await expect(dialog).toBeHidden();
    await looksRight(page);
    for (const next of ["Education", "Skills", "Projects", "Wording"]) await page.getByRole("button", { name: `Next: ${next}` }).click();

    const id = backend.profile.work[0].id;
    backend.better = { summary: "I like helping people.", [`work:${id}`]: BETTER };
    await expect(page.getByText("Free. 10 of 10 left this month.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Use my own words" })).toBeVisible();
    await looksRight(page);
    await page.getByRole("button", { name: "Improve my CV" }).click();
    await expect(page.getByRole("heading", { name: "Improving your wording…" })).toBeVisible();
    const mine = part(page, "Support Agent");
    await expect(mine.getByRole("radio", { name: "Improved wording" })).toBeChecked();
    await expect(mine).toContainText(ROUGH);
    await expect(mine).toContainText(BETTER);
    expect(backend.improveRequests).toEqual([{ cv_consent: PRIVACY_VERSION }]);
    await looksRight(page);

    await page.getByRole("button", { name: "Next: Design" }).click();
    await expect(page.getByRole("heading", { name: "Choose your design" })).toBeVisible();
  });
}

test("each part can use the improved words, my own, or my changes", async ({ page, signIn, backend }) => {
  withWork(backend);
  backend.questions = { "work:a": "How many customers a day?" };
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs/new?step=wording");
  await page.getByRole("button", { name: "Improve my CV" }).click();
  const mine = part(page, "Support Agent, Nile Pay");
  await mine.getByRole("radio", { name: "Your own words" }).check();
  await expect.poll(() => backend.worded["work:a"].own).toBe(true);
  await expect(mine.getByRole("radio", { name: "Your own words" })).toBeChecked();

  await mine.getByRole("button", { name: /^Edit the improved wording/ }).click();
  const box = mine.getByLabel("Improved wording");
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(BETTER);
  await box.fill("Helped customers");
  await step(page, "Design").click();
  await page.getByRole("dialog", { name: "Leave without saving?" }).getByRole("button", { name: "Keep editing" }).click();
  await mine.getByRole("button", { name: "Use this" }).click();
  await expect(mine.getByRole("radio", { name: "Improved, with your changes" })).toBeChecked();
  expect(backend.worded["work:a"]).toMatchObject({ own: false, text: "Helped customers" });
  await looksRight(page);
  await mine.getByRole("button", { name: "Undo my changes" }).click();
  await expect(mine).toContainText(BETTER);

  // Answering the question changes what I wrote, so there is something new to improve.
  await expect(mine).toContainText("How many customers a day?");
  await mine.getByRole("button", { name: /^Add the answer/ }).click();
  await page.getByRole("dialog").getByLabel("What did you do there?").fill(`${ROUGH}, 40 a day`);
  await page.getByRole("dialog").getByRole("button", { name: "Save job" }).click();
  await expect(page.getByRole("heading", { name: "Now let AI improve the wording" })).toBeVisible();
  await expect(page.getByText("Free. 9 of 10 left this month.")).toBeVisible();
});

test("what's typed is saved on the way to any step, and leaving asks first", async ({ page, signIn, backend }) => {
  withWork(backend);
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs/new");
  await page.getByLabel("Headline").fill("Support lead");
  await step(page, "Skills").click();
  await expect(page.getByRole("heading", { name: "Skills and languages" })).toBeVisible();
  expect(backend.profile.about.headline).toBe("Support lead");
  await page.goBack();
  await expect(page.getByLabel("Headline")).toHaveValue("Support lead");

  await page.getByLabel("Headline").fill("Something else");
  await page.getByRole("link", { name: "My CVs" }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("Headline")).toHaveValue("Something else");

  // A problem keeps them here, and Next then goes to the next step, not to the one they tried before.
  await page.getByLabel("Name", { exact: true }).fill("");
  await step(page, "Education").click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await page.getByLabel("Name", { exact: true }).fill("Omar Test");
  await page.getByRole("button", { name: "Next: Work" }).click();
  await expect(page.getByRole("heading", { name: "Your work" })).toBeVisible();

  await step(page, "About you").click();
  backend.profileSaveFails = true;
  await page.getByLabel("Headline").fill("Lost?");
  await page.getByRole("button", { name: "Next: Work" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Headline")).toHaveValue("Lost?");
});

test("a busy AI, a failed try and the monthly limit never block the way on", async ({ page, signIn, backend }) => {
  withWork(backend);
  backend.wording = { ...backend.wording, status: "pending", waiting: { reason: "ai_busy", retry_at: "2026-12-31T12:00:00Z", attempt: 1, max_attempts: 5 } };
  await page.emulateMedia({ reducedMotion: "reduce" }); // the spinner would never settle
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs/new?step=wording");
  await expect(page.getByRole("heading", { name: "The AI is busy" })).toBeVisible();
  await looksRight(page);
  await page.getByRole("button", { name: "Use my own words" }).click();
  await expect(page.getByText("We're still improving your wording")).toBeVisible();
  const before = backend.previews.length;
  backend.wording.waiting = null;
  await expect(page.getByText("We're still improving your wording")).toBeHidden({ timeout: 15_000 });
  await expect.poll(() => backend.previews.length).toBeGreaterThan(before); // the new words are on it

  backend.worded = {};
  backend.wording = { ...backend.wording, status: "failed", error: "The AI couldn't do this right now. It didn't use up an improvement.", used: 10 };
  await page.goto("/me/cvs/new?step=wording");
  await expect(page.getByRole("alert")).toContainText("Your wording wasn't improved");
  await expect(page.getByRole("button", { name: "Improve my CV" })).toBeDisabled();
  await expect(page.getByText(/You've used your 10 free improvements this month/)).toBeVisible();
  await looksRight(page);
});

test("a website goes to the AI only after a yes, and that can be taken back", async ({ page, signIn, backend }) => {
  withWork(backend);
  backend.wording.websites = false;
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs/new?step=wording");
  const box = page.getByRole("checkbox", { name: /AI may see the address of my own website/ });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect.poll(() => backend.wording.websites).toBe(true);
  await page.getByRole("button", { name: "Improve my CV" }).click();
  await expect(page.getByRole("radio", { name: "Improved wording" })).toBeChecked();
  await box.uncheck();
  await expect.poll(() => backend.wording.websites).toBe(false);
});

test("parts that stay as they are say why, and Arabic reads from the right", async ({ page, signIn, backend }) => {
  const arabic = "كنت أرد على العملاء وأحل مشاكلهم";
  backend.profile = { ...structuredClone(EMPTY_PROFILE), about: { ...EMPTY_PROFILE.about, summary: arabic }, work: [job("Call me on 0100 555 0101")] };
  backend.privateParts = ["work:a"];
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs/new?step=wording");
  await expect(part(page, "Support Agent, Nile Pay")).toContainText("we don't send it to the AI");
  await page.getByRole("button", { name: "Improve my CV" }).click();
  const summary = part(page, "Summary");
  await expect(summary).toContainText("Your own words stay here.");
  expect(await summary.getByText(arabic).evaluate((e) => getComputedStyle(e).direction)).toBe("rtl");
  await summary.getByRole("button", { name: /^Change what I wrote/ }).click();
  await expect(page.getByLabel("Tell us about yourself")).toHaveValue(arabic);
});

test("with nothing written yet, the wording step says what to do", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/cvs/new?step=wording");
  await expect(page.getByText("There's nothing to improve yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Improve my CV" })).toHaveCount(0);
  await looksRight(page);
});
