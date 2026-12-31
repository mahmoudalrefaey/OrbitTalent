import type { Page } from "@playwright/test";
import type { CandidateProfile } from "../src/api/client";
import { seriousA11yProblems } from "./support/a11y";
import { EMPTY_PROFILE, JOB_SEEKER, MY_CV, PHOTO, expect, test, type MockBackend } from "./support/backend";
import { PRIVACY_VERSION } from "../src/lib/privacy";

const job = (title: string, company: string) => ({
  id: "",
  type: "full_time" as const,
  title,
  company,
  place: "Cairo, Egypt",
  start: "2022-01",
  end: "",
  now: true,
  details: "Built payment APIs.\nLed two engineers.",
});

const FOUND: NonNullable<CandidateProfile["fill"]> = {
  cv_id: MY_CV.id,
  status: "ready",
  error: "",
  waiting: null,
  suggested: {
    about: { ...EMPTY_PROFILE.about, headline: "Backend Engineer", city: "Cairo", phone: "+20 100 555 0101" },
    work: [{ ...job("Backend Engineer", "Nile Pay"), already: true }, { ...job("Junior Developer", "Delta Soft"), already: false }],
    education: [
      { id: "", kind: "degree", level: "bachelor", degree: "Computer Science", school: "Cairo University", start: "2015", end: "2019", grade: "", details: "", already: false },
    ],
    skills: { skills: ["Python", "Docker"], languages: [], certificates: [{ name: "CKA", issuer: "CNCF", year: "2024" }] },
    projects: [],
  },
};

const FULL: CandidateProfile = {
  ...EMPTY_PROFILE,
  about: {
    ...EMPTY_PROFILE.about,
    headline: "Backend Engineer",
    summary: "I build payment systems.",
    city: "Cairo",
    country: "Egypt",
    phone: "+20 100 555 0101",
    portfolio: "https://omar.example.com",
    links: ["https://www.linkedin.com/in/omar-test", "https://github.com/omar-test", "https://x.com/omar-test"],
    level: "experienced",
    years: 7,
  },
  work: [
    { ...job("Backend Engineer", "Nile Pay"), id: "a" },
    { ...job("Junior Developer", "Delta Soft"), id: "b", start: "2019-02", end: "2021-12", now: false },
  ],
  education: [{ id: "c", kind: "degree", level: "bachelor", degree: "Computer Science", school: "Cairo University", start: "2015", end: "2019", grade: "Very good", details: "" }],
  skills: { skills: ["Python", "PostgreSQL"], languages: ["Arabic (native)", "English"], certificates: [{ name: "CKA", issuer: "CNCF", year: "2024" }] },
  projects: [{ id: "d", name: "Ledger", link: "https://example.com/ledger", details: "An open ledger." }],
  achievements: [{ id: "e", kind: "award", title: "Engineer of the year", org: "Nile Pay", year: "2024" }],
  wishes: { ...EMPTY_PROFILE.wishes, search: "looking", types: ["full_time"], ways: ["remote"], roles: ["Backend Engineer"], start: "In one month", salary: 60000, currency: "EGP" },
  personal: { ...EMPTY_PROFILE.personal, birth: "1995-04-12", nationality: "Egypt" },
};

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const open = (page: Page, section = "") => page.goto(section ? `/me/profile/edit/${section}` : "/me/profile");
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click();

async function looksRight(page: Page) {
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
    // Colours fade in over a moment; axe would measure them half way.
    await page.waitForTimeout(400);
    expect(await seriousA11yProblems(page)).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

for (const size of ["", " @mobile"]) {
  test(`the profile is in the menu, accessible in light and dark, and fits the screen${size}`, async ({ page, signIn, backend }) => {
    backend.profile = { ...structuredClone(FULL), photo: "a1b2" };
    await signIn(JOB_SEEKER);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("link", { name: "Profile", exact: true }).filter({ visible: true }).last().click();
    await expect(page).toHaveURL("/me/profile");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Omar Test");
    await expect(region(page, "Work").getByRole("heading", { level: 3 })).toHaveText(["Backend Engineer", "Junior Developer"]);
    await expect(region(page, "Work").getByText("Feb 2019 to Dec 2021 · 2 years 11 months · Full time")).toBeVisible();
    await expect(region(page, "What I'm looking for").getByText("EGP 60,000 a month, net")).toBeVisible();
    await looksRight(page);
  });

  test(`a new profile starts with the CV${size}`, async ({ page, signIn }) => {
    await signIn(JOB_SEEKER);
    await open(page);
    await expect(page.getByRole("heading", { name: "Two ways to fill this in" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add a job" })).toBeVisible();
    await looksRight(page);
    await page.getByRole("button", { name: "Start with my CV" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Upload a CV" }).click();
    await expect(page).toHaveURL("/me/cvs");
  });

  for (const titles of [
    ["About you", "Experience", "Education"],
    ["Skills and languages", "Projects and achievements", "What I'm looking for"],
    ["Contact and place", "Social links", "Personal details"],
  ]) {
    test(`editing is accessible and fits the screen: ${titles.join(", ")}${size}`, async ({ page, signIn, backend }) => {
      test.setTimeout(60_000); // two full accessibility checks for every section
      backend.profile = structuredClone(FULL);
      await signIn(JOB_SEEKER);
      await open(page);
      await page.getByRole("link", { name: "Edit profile" }).click();
      if (size) await looksRight(page);
      for (const title of titles) {
        await page.getByRole("link", { name: title }).filter({ visible: true }).click();
        await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
        await looksRight(page);
        if (size) await page.getByRole("link", { name: "All sections" }).click();
      }
    });
  }
}

test("the preview follows what's typed, and saving sends only that section", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "about");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await page.getByLabel("Headline").fill("Backend Engineer");
  await expect(region(page, "How it looks").getByText("Backend Engineer")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Omar T.");
  await save(page);
  await expect(page.getByText("About you: saved.")).toBeVisible();
  expect(backend.profileSaves).toEqual([{ about: { ...EMPTY_PROFILE.about, headline: "Backend Engineer" } }]);
  expect(backend.detailChanges).toEqual([{ name: "Omar T." }]);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});

test("wishes are chosen from lists and buttons", async ({ page, signIn, backend }) => {
  backend.profile.wishes.start = "After my notice period";
  await signIn(JOB_SEEKER);
  await open(page, "looking-for");
  await expect(page.getByRole("button", { name: "After my notice period" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Looking now" }).click();
  await page.getByRole("button", { name: "Full time" }).click();
  await page.getByRole("button", { name: "Remote" }).click();
  await page.getByRole("button", { name: "Hybrid" }).click();
  await page.getByRole("button", { name: "Hybrid" }).click();
  await page.getByLabel("Job titles").fill("Data Engineer");
  await page.getByLabel("Lowest monthly salary").fill("60,000");
  await page.getByLabel("Currency").selectOption("EGP");
  await save(page);
  await expect(page.getByText("What I'm looking for: saved.")).toBeVisible();
  expect(backend.profileSaves).toEqual([
    {
      wishes: {
        ...EMPTY_PROFILE.wishes, search: "looking", types: ["full_time"], ways: ["remote"], roles: ["Data Engineer"],
        salary: 60000, currency: "EGP", start: "After my notice period",
      },
    },
  ]);
});

test("adding, editing, removing and bringing back a job", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page);
  await page.getByRole("button", { name: "Add a job" }).click();
  const box = page.getByRole("dialog");
  await box.getByRole("button", { name: "Save job" }).click();
  await expect(box.getByText("Add a job title or a company.")).toBeVisible();
  await box.getByLabel("Job title").fill("Data Engineer");
  await box.getByLabel("From, month").selectOption("Mar");
  await box.getByRole("button", { name: "Save job" }).click();
  await expect(box.getByText("Choose the year too.")).toBeVisible();
  await box.getByLabel("From, year").selectOption("2023");
  await box.getByLabel("To, year").selectOption("2021");
  await box.getByRole("button", { name: "Save job" }).click();
  await expect(box.getByText("This is before the start date.")).toBeVisible();
  await box.getByLabel("I work here now").check();
  await box.getByRole("button", { name: "Save job" }).click();
  await expect(box).toBeHidden();
  expect(backend.profile.work).toMatchObject([{ title: "Data Engineer", start: "2023-03", end: "", now: true }]);

  await region(page, "Work").getByRole("link", { name: "Edit Work" }).click();
  await page.getByRole("button", { name: "Edit Data Engineer" }).click();
  await box.getByLabel("Company").fill("Nile Pay");
  await box.getByRole("button", { name: "Save job" }).click();
  await expect(box).toBeHidden();
  expect(backend.profile.work).toMatchObject([{ title: "Data Engineer", company: "Nile Pay" }]);

  await page.getByRole("button", { name: "Remove Data Engineer, Nile Pay" }).click();
  await expect(page.getByText("No jobs yet.")).toBeVisible();
  expect(backend.profile.work).toEqual([]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Edit Data Engineer, Nile Pay" })).toBeVisible();
  expect(backend.profile.work).toHaveLength(1);
});

test("a window with changes asks before it closes, and keeps them when saving fails", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "projects");
  await page.getByRole("button", { name: "Add a project" }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("Project name").fill("Ledger");
  await page.keyboard.press("Escape");
  await expect(box.getByText("Close without saving?")).toBeVisible();
  await box.getByRole("button", { name: "Keep editing" }).click();
  backend.profileSaveFails = true;
  await box.getByRole("button", { name: "Save project" }).click();
  await expect(box.getByText("We couldn't save this right now. Try again.")).toBeVisible();
  await expect(box.getByLabel("Project name")).toHaveValue("Ledger");
  await box.getByRole("button", { name: "Cancel" }).click();
  await box.getByRole("button", { name: "Don't save" }).click();
  await expect(box).toBeHidden();
  expect(backend.profile.projects).toEqual([]);
});

test("degrees, courses, certificates and achievements each go to their own list", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "education");
  const box = page.getByRole("dialog");
  const add = async (kind: string, field: string, value: string) => {
    await page.getByRole("button", { name: `Add ${kind}` }).click();
    await box.getByLabel(field, { exact: true }).fill(value);
    await box.getByRole("button", { name: /^Save / }).click();
    await expect(box).toBeHidden();
  };
  await add("a degree", "Field", "Physics");
  await add("a course", "Course or training", "Docker basics");
  await open(page, "skills");
  await add("a certificate", "Certificate", "CKA");
  await open(page, "projects");
  await add("an achievement", "Title", "Best thesis");
  expect(backend.profile.education).toMatchObject([{ kind: "degree", degree: "Physics" }, { kind: "course", degree: "Docker basics" }]);
  expect(backend.profile.skills.certificates).toEqual([{ name: "CKA", issuer: "", year: "" }]);
  expect(backend.profile.achievements).toMatchObject([{ kind: "award", title: "Best thesis" }]);
});

test("leaving a section with changes asks first", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "contact");
  await page.getByLabel("City").fill("Giza");
  await page.getByRole("link", { name: "Social links" }).click();
  const box = page.getByRole("dialog", { name: "Leave without saving?" });
  await box.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("City")).toHaveValue("Giza");
  await page.getByRole("button", { name: "Undo changes" }).click();
  await expect(page.getByLabel("City")).toHaveValue("");

  await page.getByLabel("City").fill("Giza");
  await page.getByRole("link", { name: "Social links" }).click();
  await box.getByRole("button", { name: "Leave without saving" }).click();
  await expect(page).toHaveURL("/me/profile/edit/links");
  expect(backend.profileSaves).toEqual([]);
});

test("personal details can be changed or cleared, and are for people aged 18 or older", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "personal");
  await expect(page.getByText("It never goes to the AI, never changes a score, and stays off your public profile")).toBeVisible();
  const year = page.getByLabel("Year", { exact: true });
  await page.getByLabel("Day", { exact: true }).selectOption("31");
  await page.getByLabel("Month", { exact: true }).selectOption("Dec");
  await year.selectOption(String(new Date().getFullYear() - 17));
  await save(page);
  await expect(page.getByText("Orbit Talent is for people aged 18 or older.")).toBeVisible();
  await page.getByLabel("Month", { exact: true }).selectOption("Feb");
  await year.selectOption("1995");
  await save(page);
  await expect(page.getByText("Choose a real day, month and year, or clear all three.")).toBeVisible();
  await page.getByLabel("Day", { exact: true }).selectOption("3");
  await save(page);
  await expect(page.getByText("Personal details: saved.")).toBeVisible();
  expect(backend.profileSaves).toEqual([{ personal: { ...EMPTY_PROFILE.personal, birth: "1995-02-03" } }]);
  await expect(region(page, "Only you see this").getByText("3 Feb 1995")).toBeVisible();
});

test("links are for social pages: a repository or a website is sent to its own place", async ({ page, signIn, backend }) => {
  backend.profile.about.links = ["https://github.com/omar-test", "https://x.com/omar-test"];
  await signIn(JOB_SEEKER);
  await open(page, "links");
  await expect(page.getByLabel("GitHub")).toHaveValue("https://github.com/omar-test");
  await page.getByLabel("GitHub").fill("https://github.com/omar-test/ledger");
  await page.getByLabel("LinkedIn").fill("example.com/omar");
  await save(page);
  await expect(page.getByText("This is a repository. Add it under Projects instead.")).toBeVisible();
  await expect(page.getByText("Enter the address of your page, such as linkedin.com/in/you.")).toBeVisible();
  await page.getByLabel("GitHub").fill("github.com/omar-test");
  await page.getByLabel("LinkedIn").fill("linkedin.com/in/omar-test");
  await page.getByRole("textbox", { name: "Other social links" }).fill("https://omar.example.com");
  await save(page);
  await expect(page.getByText(/omar.example.com isn't your page on a social site/)).toBeVisible();
  expect(backend.profileSaves).toEqual([]);
  await page.getByRole("textbox", { name: "Other social links" }).fill("https://behance.net/omar");
  await save(page);
  await expect(page.getByText("Social links: saved.")).toBeVisible();
  expect(backend.profile.about.links).toEqual(["linkedin.com/in/omar-test", "github.com/omar-test", "https://x.com/omar-test", "https://behance.net/omar"]);
});

test("a photo is saved as soon as it's chosen, and can be removed", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "about");
  await page.getByLabel("Photo file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PHOTO });
  await expect(page.getByText("Your photo is saved.")).toBeVisible();
  expect(backend.profile.photo).toBe("a1b2");
  await expect(region(page, "About you").or(page.locator("form")).locator("img").first()).toBeVisible();
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByText("Your photo is removed.")).toBeVisible();
  expect(backend.profile.photo).toBe("");
  await page.getByLabel("Photo file").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.getByText("This photo is over 5 MB. Choose a smaller one.")).toBeVisible();
});

const startFill = async (page: Page, backend: MockBackend) => {
  backend.cvs = [MY_CV];
  await open(page);
  await page.getByRole("button", { name: /^(Fill from|Start with) my CV$/ }).click();
  return page.getByRole("dialog");
};

test("filling from a CV adds only what the person ticks", async ({ page, signIn, backend }) => {
  backend.fillFinds = structuredClone(FOUND);
  backend.profile.about.city = "Giza";
  backend.profile.work = [{ ...job("Backend Engineer", "Nile Pay"), id: "a" }];
  await signIn(JOB_SEEKER);
  const fill = await startFill(page, backend);
  await expect(fill.getByText("AI reads this CV without your name or contact details.")).toBeVisible();
  await expect(fill.getByRole("link", { name: /Privacy policy/ })).toBeVisible();
  await fill.getByRole("button", { name: "Read my CV" }).click();
  await expect(fill.getByText("Reading your CV…")).toBeVisible();
  expect(backend.fillRequests).toEqual([{ cv_id: MY_CV.id, cv_consent: PRIVACY_VERSION }]);

  // Nothing the profile already has is replaced unless the person says so.
  await expect(fill.getByLabel("Use this city")).not.toBeChecked();
  await expect(fill.getByText("Replaces: Giza")).toBeVisible();
  await expect(fill.getByLabel("Use this headline")).toBeChecked();
  await expect(fill.getByText("Already in your profile")).toHaveCount(1);
  expect(backend.profileSaves).toEqual([]);
  expect(await seriousA11yProblems(page)).toEqual([]);

  await fill.getByLabel("Use this phone").uncheck();
  await fill.getByLabel("Headline", { exact: true }).fill("Senior Backend Engineer");
  await fill.getByLabel("Docker").uncheck();
  await fill.getByLabel("Add Computer Science, Cairo University").uncheck();
  await fill.getByRole("button", { name: "Edit Junior Developer, Delta Soft" }).click();
  await fill.getByLabel("Job title").fill("Developer");
  await page.keyboard.press("Escape");
  await expect(fill.getByText("Close and lose your changes here?")).toBeVisible();
  await fill.getByRole("button", { name: "Keep checking" }).click();
  await fill.getByRole("button", { name: "Add to my profile" }).click();
  await expect(page.getByText("Added to your profile.")).toBeVisible();
  await expect(fill).toBeHidden();
  expect(backend.profileSaves).toEqual([
    {
      about: { headline: "Senior Backend Engineer" },
      work: [{ ...job("Developer", "Delta Soft") }],
      skills: { skills: ["Python"], certificates: [{ name: "CKA", issuer: "CNCF", year: "2024" }] },
    },
  ]);
  await expect(region(page, "Work").getByRole("heading", { name: "Developer", exact: true })).toBeVisible();
});

test("suggestions wait on the profile, and can be discarded", async ({ page, signIn, backend }) => {
  backend.profile.fill = structuredClone(FOUND);
  await signIn(JOB_SEEKER);
  await open(page);
  await page.getByRole("button", { name: "Check what we found" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("button", { name: "Start with my CV" })).toBeVisible();
  expect(backend.profile.work).toEqual([]);
});

test("a CV we can't read says so, and another can be tried", async ({ page, signIn, backend }) => {
  backend.fillFinds = { ...FOUND, status: "failed", suggested: null, error: "This file has no text we can read." };
  await signIn(JOB_SEEKER);
  const fill = await startFill(page, backend);
  await fill.getByRole("button", { name: "Read my CV" }).click();
  await expect(fill.getByText("This file has no text we can read.")).toBeVisible();
  await expect(fill.getByRole("button", { name: "Read my CV" })).toBeVisible();
  await fill.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Try another CV" })).toBeVisible();
});

test("a busy AI is explained, and the person can stop waiting", async ({ page, signIn, backend }) => {
  backend.cvs = [MY_CV];
  backend.profile.fill = {
    cv_id: MY_CV.id,
    status: "processing",
    error: "",
    suggested: null,
    waiting: { reason: "ai_busy", retry_at: "2026-12-30T12:00:00Z", attempt: 1, max_attempts: 5 },
  };
  await signIn(JOB_SEEKER);
  await open(page);
  await expect(page.getByText("AI is busy")).toBeVisible();
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Start with my CV" })).toBeVisible();
});

test("clearing the profile empties it, after asking", async ({ page, signIn, backend }) => {
  backend.profile = structuredClone(FULL);
  await signIn(JOB_SEEKER);
  await open(page);
  await page.getByRole("button", { name: "Clear my profile" }).click();
  const box = page.getByRole("dialog");
  await box.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByText("I build payment systems.")).toBeVisible();
  await page.getByRole("button", { name: "Clear my profile" }).click();
  await box.getByRole("button", { name: "Clear my profile" }).click();
  await expect(page.getByText("Your profile is empty.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start with my CV" })).toBeVisible();
});

for (const size of ["", " @mobile"]) {
  test(`a profile is private until its switch is on, and shows only what was chosen${size}`, async ({ page, signIn, backend, context, browser }) => {
    test.setTimeout(60_000);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    backend.profile = { ...structuredClone(FULL), photo: "a1b2" };
    await signIn(JOB_SEEKER);
    await open(page);
    const card = region(page, "Public profile");
    const toggle = card.getByRole("switch", { name: "Public profile" });
    await expect(card.getByText("Off. Only you can see your profile.")).toBeVisible();
    await toggle.click();
    const box = page.getByRole("dialog");
    await expect(box.getByRole("switch", { name: "Work and experience" })).toBeChecked();
    for (const hidden of ["Email", "Phone", "Lowest salary", "Birth date", "Gender", "Nationality", "Marital status"])
      await expect(box.getByRole("switch", { name: hidden })).not.toBeChecked();
    await looksRight(page);

    // Closing without agreeing changes nothing.
    await box.getByRole("button", { name: "Keep it private" }).click();
    await expect(toggle).not.toBeChecked();
    expect(backend.shareRequests).toEqual([]);

    await toggle.click();
    await box.getByRole("switch", { name: "Projects" }).click();
    await box.getByRole("switch", { name: "Email" }).click();
    await box.getByRole("button", { name: "Make it public" }).click();
    await expect(toggle).toBeChecked();
    expect(backend.shareRequests).toMatchObject([{ on: false }, { on: false }, { on: true, consent: PRIVACY_VERSION }]);
    expect(backend.shareRequests[0].consent).toBeUndefined();
    await looksRight(page);

    await card.getByRole("button", { name: "Copy link" }).click();
    await expect(page.getByText("Link copied.")).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).pathname).toBe("/p/abc123");

    // Someone else, without an account.
    const elsewhere = await browser.newContext({ viewport: page.viewportSize() });
    const guest = await elsewhere.newPage();
    await backend.install(guest);
    await guest.goto(link);
    await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Omar Test");
    await expect(guest).toHaveTitle("Omar Test | Orbit Talent");
    await expect(guest.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(guest.getByText("omar@example.com")).toBeVisible();
    await expect(guest.getByText("Ledger")).toBeHidden();
    await expect(guest.getByText("60,000")).toBeHidden();
    await expect(guest.getByText("+20 100 555 0101")).toBeHidden();
    await expect(guest.getByRole("button", { name: /edit|add/i })).toHaveCount(0);
    await looksRight(guest);

    await toggle.click();
    await expect(page.getByText("Your profile is private again. The link stopped working.")).toBeVisible();
    await guest.reload();
    await expect(guest.getByRole("heading", { level: 1 })).toHaveText("This profile isn't public");
    await looksRight(guest);
    await elsewhere.close();
  });
}

test("a change made here can't make a profile public that was made private in another tab", async ({ page, signIn, backend }) => {
  backend.profile = structuredClone(FULL);
  backend.profile.sharing = { ...backend.profile.sharing, on: true, slug: "abc123" };
  await signIn(JOB_SEEKER);
  await open(page);
  await page.getByRole("button", { name: "Choose what people see" }).click();
  backend.profile = { ...backend.profile, sharing: { ...backend.profile.sharing, on: false } };
  await page.getByRole("dialog").getByRole("switch", { name: "Phone" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Your last change isn't saved.");
  await expect(page.getByRole("dialog").getByRole("switch", { name: "Phone" })).not.toBeChecked();
  expect(backend.profile.sharing.on).toBe(false);
});

test("links show the icon and name of their site", async ({ page, signIn, backend }) => {
  backend.profile = structuredClone(FULL);
  await signIn(JOB_SEEKER);
  await open(page);
  const links = page.getByRole("list", { name: "Social links and website" }).getByRole("link");
  await expect(links).toHaveText(["omar.example.com", "LinkedIn omar-test", "GitHub omar-test", "X omar-test"]);
  await expect(links.locator("svg")).toHaveCount(4);
});

test("skills are added with Enter, and removed one by one", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page, "skills");
  const input = page.getByRole("textbox", { name: "Languages" });
  for (const word of ["Arabic", "arabic", "English"]) {
    await input.fill(word);
    await input.press("Enter");
  }
  await page.getByRole("button", { name: "Remove Arabic" }).click();
  await page.getByRole("textbox", { name: "Skills" }).fill("Python, C++");
  await save(page);
  await expect(page.getByText("Skills and languages: saved.")).toBeVisible();
  expect(backend.profileSaves).toEqual([{ skills: { skills: ["Python", "C++"], languages: ["English"], certificates: [] } }]);
});

test("the next person to sign in on this tab never sees the last one's profile", async ({ page, signIn, backend }) => {
  backend.profile = structuredClone(FULL);
  await signIn(JOB_SEEKER);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("link", { name: "Profile", exact: true }).filter({ visible: true }).last().click();
  await expect(page.getByText("I build payment systems.")).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).last().click();
  // Signing out passes through /signin on its way to the home page.
  await expect(page).toHaveURL("/");
  await expect(page.getByText("I build payment systems.")).toBeHidden();

  const nour = { ...JOB_SEEKER, email: "nour@example.com", name: "Nour Test", me: { ...JOB_SEEKER.me, user_id: "00000000-0000-4000-8000-000000000009", email: "nour@example.com", name: "Nour Test" } };
  backend.accounts.push(nour);
  backend.profile = structuredClone(EMPTY_PROFILE);
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/me/profile", async (r) => { await held; await r.fallback(); });
  await signInHere(page, nour.email);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("link", { name: "Profile", exact: true }).filter({ visible: true }).last().click();
  await expect(page.getByRole("status", { name: "Loading" })).toBeVisible();
  await expect(page.getByText("I build payment systems.")).toBeHidden();
  release();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nour Test");
});

/** Through the page that's already open: loading a new one would clear the memory being tested. */
async function signInHere(page: Page, email: string) {
  if (!page.url().includes("/signin")) await page.getByRole("link", { name: /sign in/i }).first().click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/me");
}
