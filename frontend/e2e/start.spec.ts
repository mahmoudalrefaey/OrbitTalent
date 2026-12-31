import type { Page } from "@playwright/test";
import { PRIVACY_VERSION } from "../src/lib/privacy";
import { seriousA11yProblems } from "./support/a11y";
import { EMAILED_CODE, JOB_SEEKER, MY_CV, expect, joining, test } from "./support/backend";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const next = (page: Page, name = "Continue") => page.getByRole("button", { name, exact: true }).click();
const choose = (page: Page, name: string) => page.getByRole("radio", { name: new RegExp(`^${name}`) }).check({ force: true });
const card = (page: Page) => page.getByRole("complementary", { name: "Your profile so far" });

async function birth(page: Page, year = "1997") {
  await page.getByLabel("Day", { exact: true }).selectOption("4");
  await page.getByLabel("Month", { exact: true }).selectOption("May");
  await page.getByLabel("Year", { exact: true }).selectOption(year);
}
async function partOne(page: Page, gender: "Male" | "Female" = "Male") {
  await birth(page);
  await choose(page, gender);
  await page.getByLabel("Nationality").selectOption("Egypt");
  await next(page);
}
async function partTwo(page: Page) {
  await expect(heading(page)).toHaveText("Where can employers reach you?");
  await page.getByLabel("Country you live in now").selectOption("Egypt");
  await page.getByLabel("City").fill("Cairo");
  await page.getByLabel("Phone").pressSequentially("100 555 0101");
  await next(page);
}
async function looksRight(page: Page) {
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
    await page.waitForTimeout(800); // colours and the orbit finish changing
    expect(await seriousA11yProblems(page)).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

for (const size of ["", " @mobile"]) {
  test(`joining: every part, the welcome, then Home, accessible in light and dark${size}`, async ({ page, signIn, backend }) => {
    test.slow(); // six screens, each checked in light and dark
    backend.accounts = [joining()];
    await signIn(backend.accounts[0]);
    await expect(heading(page)).toHaveText("Nice to meet you, Omar");
    await expect(page.getByText("Step 2 of 2, part 1 of 3")).toBeVisible();
    await looksRight(page);
    await partOne(page);
    await expect(heading(page)).toBeFocused();
    await expect(card(page).getByText(/years old, male/).filter({ visible: true })).toBeVisible();
    await looksRight(page);
    await partTwo(page);
    await expect(heading(page)).toHaveText("Two things employers often ask");
    await choose(page, "Completed");
    await choose(page, "Prefer not to say");
    await looksRight(page);
    await next(page, "Finish");

    await expect(page).toHaveURL("/ready");
    await expect(heading(page)).toHaveText("Your account is ready, Omar");
    await looksRight(page);
    expect(backend.aboutYou).toEqual([
      { birth: "1997-05-04", gender: "male", nationality: "Egypt", finish: false, cv_consent: PRIVACY_VERSION },
      { country: "Egypt", city: "Cairo", phone: "+20 100 555 0101", finish: false, cv_consent: PRIVACY_VERSION },
      { military: "completed", marital: "prefer_not", finish: true, cv_consent: PRIVACY_VERSION },
    ]);
    await page.getByRole("button", { name: "Look around first" }).click();
    await expect(page).toHaveURL("/me");
    await expect(heading(page)).toHaveText("Hello, Omar");
    await expect(page.getByText("4 steps to go until you're ready to apply.")).toBeVisible();
    await looksRight(page);
    await page.goto("/ready");
    await expect(page).toHaveURL("/me");
  });
}

test("step 2 can't be avoided by typing an address", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  for (const path of ["/me", "/me/cvs", "/me/profile", "/me/settings", "/ready", "/app"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/start");
  }
});

test("missing answers are named, and the first one gets the focus", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  await next(page);
  for (const text of ["Choose your birth date.", "Choose one.", "Choose your nationality."]) await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByLabel("Day", { exact: true })).toBeFocused();
  await birth(page);
  await expect(page.getByText("Choose your birth date.")).toHaveCount(0);
  await next(page);
  await expect(page.getByRole("radio", { name: "Female" })).toBeFocused();
  expect(backend.aboutYou).toEqual([]);
});

test("a country fills in its phone code, and typing starts after it", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  await partOne(page);
  await page.getByLabel("Country you live in now").selectOption("Saudi Arabia");
  await expect(page.getByLabel("Phone")).toHaveValue("+966 ");
  await page.getByLabel("Country you live in now").selectOption("Egypt");
  await expect(page.getByLabel("Phone")).toHaveValue("+20 ");
  await page.getByLabel("City").fill("Cairo");
  await next(page);
  await expect(page.getByText("Type your phone number with its country code.")).toBeVisible();
  await page.getByLabel("Phone").pressSequentially("١٠٠ 555 0101");
  await expect(page.getByLabel("Phone")).toHaveValue("+20 100 555 0101");
});

test("military service and marital status can stay empty, and women aren't asked the first", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  await partOne(page, "Female");
  await partTwo(page);
  await expect(page.getByRole("group", { name: "Marital status" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Military service" })).toHaveCount(0);
  await choose(page, "Single");
  await page.getByText("Single", { exact: true }).last().click(); // again: clears it
  await next(page, "Finish");
  await expect(page).toHaveURL("/ready");
  expect(backend.aboutYou[2]).toEqual({ marital: "", finish: true, cv_consent: PRIVACY_VERSION });
});

test("closing the browser halfway keeps the answers", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  await partOne(page);
  await expect(heading(page)).toHaveText("Where can employers reach you?");
  await page.goto("/me");
  await expect(heading(page)).toHaveText("Where can employers reach you?");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Year", { exact: true })).toHaveValue("1997");
  await expect(page.getByRole("radio", { name: "Male", exact: true })).toBeChecked();
});

test("an answer that isn't saved says so, and nothing typed is lost", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  backend.profileSaveFails = true;
  await partOne(page);
  await expect(page.getByRole("alert")).toContainText("We couldn't save this right now.");
  backend.profileSaveFails = false;
  await next(page);
  await expect(heading(page)).toHaveText("Where can employers reach you?");
});

test("someone under 18 is told kindly, and can delete the account", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  await birth(page, String(new Date().getFullYear() - 16));
  await choose(page, "Male");
  await page.getByLabel("Nationality").selectOption("Egypt");
  await next(page);
  await expect(heading(page)).toHaveText("Come back when you're 18");
  await expect(heading(page)).toBeFocused();
  expect(await seriousA11yProblems(page)).toEqual([]);
  expect(backend.aboutYou).toEqual([]);
  await page.getByRole("button", { name: "I chose the wrong date" }).click();
  await expect(heading(page)).toHaveText("Nice to meet you, Omar");
  await next(page);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByLabel("Code from the email").fill(EMAILED_CODE);
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page).toHaveURL("/account-deleted");
  expect(backend.deleted).toEqual([JOB_SEEKER.email]);
});

test("nobody is trapped: sign out, the privacy page and deleting the account all work", async ({ page, signIn, backend }) => {
  backend.accounts = [joining()];
  await signIn(backend.accounts[0]);
  // Opens in a new tab, which these mocks don't reach, so read it in this one.
  await expect(page.getByRole("link", { name: /privacy policy/ })).toHaveAttribute("target", "_blank");
  await page.goto("/privacy");
  await expect(heading(page)).toHaveText("Privacy at Orbit Talent");
  await page.goto("/start");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(heading(page)).toHaveText("Leaving Orbit Talent?");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByLabel("Code from the email")).toBeFocused();
  await page.getByRole("button", { name: "Back to the questions" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/signin");
  await expect.poll(() => backend.signOuts).toEqual(["local"]);
});

// ------------------------------------------------------------------ the welcome and Home

const PDF = { name: "omar.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };

test("the welcome takes the CV straight away, and says so if it can't be read", async ({ page, signIn, backend }) => {
  const me = joining();
  backend.accounts = [{ ...me, me: { ...me.me, needs_about_you: false } }];
  await signIn(backend.accounts[0]);
  backend.uploadFails = true;
  await page.getByLabel("CV file").setInputFiles(PDF);
  await expect(page.getByRole("alert")).toContainText("This file has no text we can read.");
  backend.uploadFails = false;
  await page.getByLabel("CV file").setInputFiles(PDF);
  await expect(page).toHaveURL("/me");
  expect(backend.uploads).toEqual(["omar.pdf"]);
  await expect(page.getByRole("heading", { name: "Finish your profile from your CV" })).toBeVisible();
  await expect(page.getByText("3 steps to go")).toBeVisible();
});

test("the guide always opens the next step in the right place", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  const step = page.getByRole("listitem").and(page.locator("[aria-current=step]"));
  await expect(step).toContainText("Add your CV");
  await page.getByLabel("CV file").setInputFiles(PDF);
  await expect(step).toContainText("Finish your profile from your CV");
  await page.getByRole("button", { name: "Fill my profile" }).click();
  await expect(page).toHaveURL("/me/profile");
  await expect(page.getByRole("dialog").getByLabel("CV")).toBeVisible();

  backend.profile.skills.skills = ["Python"];
  await page.goto("/me");
  await expect(step).toContainText("Check your CV for a job");
  await page.getByRole("button", { name: "Check a job" }).click();
  await expect(page).toHaveURL("/me/assess");

  backend.guide = { check: true, tailor: true, assessment_id: 3 };
  await page.goto("/me");
  await expect(page.getByText("You're ready to apply. One more thing, if you like.")).toBeVisible();
  await page.getByRole("button", { name: "Choose what people see" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make it public" }).click();
  await page.getByRole("link", { name: "Home", exact: true }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { name: "Found a job you like?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show my first steps" })).toHaveCount(0);
});

test("tailoring opens the job that was checked", async ({ page, signIn, backend }) => {
  backend.cvs = [MY_CV];
  backend.profile.skills.skills = ["Python"];
  backend.guide = { check: true, tailor: false, assessment_id: 3 };
  await page.route("**/api/me/assessments/3**", (r) => r.fulfill({ status: 404, json: { detail: "Not found" } }));
  await signIn(JOB_SEEKER);
  await page.getByRole("button", { name: "Tailor my CV" }).click();
  await expect(page).toHaveURL("/me/assessments/3");
});

for (const size of ["", " @mobile"]) {
  test(`hiding the guide is remembered, can be undone, and leaves a useful Home${size}`, async ({ page, signIn, backend }) => {
    backend.assessments = [
      { id: 3, cv_document_id: 7, parent_id: null, job_title: "Backend Engineer, Nile Pay", status: "done", fit_score: 72, created_at: "2026-12-29T09:00:00Z" } as never,
    ];
    await signIn(JOB_SEEKER);
    await page.getByRole("button", { name: "Hide this guide" }).click();
    await expect(page.getByRole("heading", { name: "Found a job you like?" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("heading", { name: "Your first steps" })).toBeVisible();
    await page.getByRole("button", { name: "Hide this guide" }).click();
    await expect(page.getByRole("heading", { name: "Found a job you like?" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("link", { name: /Backend Engineer, Nile Pay/ })).toHaveAttribute("href", "/me/assessments/3");
    await expect(page.getByText("0 of 10").first()).toBeVisible();
    await looksRight(page);
    await page.getByRole("button", { name: "Show my first steps" }).click();
    await expect(page.getByRole("heading", { name: "Your first steps" })).toBeVisible();
    expect(backend.detailChanges).toEqual([true, false, true, false].map((guide_hidden) => ({ guide_hidden })));
  });
}

test("empty pages point to the next step", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/assessments");
  await page.getByRole("link", { name: "Add my CV" }).click();
  await expect(page).toHaveURL("/me/cvs");
  await expect(page.getByRole("link", { name: "Check my CV for a job" })).toHaveCount(0); // nothing to check yet
  await page.getByLabel("CV file").setInputFiles(PDF);
  await expect(page.getByRole("list", { name: "Your CVs" })).toContainText("Backend CV");
  expect(backend.uploads).toEqual(["omar.pdf"]);
});

test("Prefer not to say never shows on the profile", async ({ page, signIn, backend }) => {
  backend.profile.personal = { ...backend.profile.personal, marital: "prefer_not", gender: "male" };
  await signIn(JOB_SEEKER);
  await page.goto("/me/profile");
  await expect(page.getByText("Male", { exact: true })).toBeVisible();
  await expect(page.getByText("Marital status")).toHaveCount(0);
  await expect(page.getByText(/prefer/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Choose what people see" }).click();
  await expect(page.getByRole("dialog").getByText("Marital status")).toContainText("(empty)");
});
