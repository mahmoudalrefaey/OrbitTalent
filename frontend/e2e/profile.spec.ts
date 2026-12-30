import type { Page } from "@playwright/test";
import type { CandidateProfile } from "../src/api/client";
import { seriousA11yProblems } from "./support/a11y";
import { EMPTY_PROFILE, JOB_SEEKER, MY_CV, expect, test } from "./support/backend";

const job = (title: string, company: string, already = false) => ({
  id: "",
  title,
  company,
  start: "Jan 2022",
  end: "Present",
  details: "Built payment APIs.\nLed two engineers.",
  already,
});

const FOUND: CandidateProfile["fill"] = {
  cv_id: MY_CV.id,
  status: "ready",
  error: "",
  waiting: null,
  suggested: {
    about: { ...EMPTY_PROFILE.about, headline: "Backend Engineer", city: "Cairo", phone: "+20 100 555 0101" },
    work: [job("Backend Engineer", "Nile Pay", true), job("Junior Developer", "Delta Soft")],
    education: [],
    skills: { skills: ["Python", "Docker"], languages: [], certificates: [] },
    projects: [],
  },
};

const section = (page: Page, name: string) => page.getByRole("region", { name });
const open = async (page: Page) => {
  await page.goto("/me/profile");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profile");
};

for (const size of ["", " @mobile"]) {
  test(`Profile is in the menus, accessible in light and dark, and fits the screen${size}`, async ({ page, signIn, backend }) => {
    backend.cvs = [MY_CV];
    backend.profile = { ...backend.profile, work: [{ ...job("Backend Engineer", "Nile Pay"), id: "a" }], fill: FOUND };
    await signIn(JOB_SEEKER);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("link", { name: "Profile" }).filter({ visible: true }).last().click();
    await expect(page).toHaveURL("/me/profile");
    await expect(page.getByText("Junior Developer")).toBeVisible();
    await section(page, "Work experience").getByRole("button", { name: "Edit Backend Engineer, Nile Pay" }).click();
    for (const dark of [false, true]) {
      await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
      // Colours fade in over a moment; axe would measure them half way.
      await page.waitForTimeout(400);
      expect(await seriousA11yProblems(page)).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("each section saves on its own", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page);
  const about = section(page, "About you");
  await expect(about.getByRole("button", { name: "Save" })).toBeDisabled();
  await about.getByLabel("Headline").fill("Backend Engineer");
  await about.getByLabel("Links").fill("github.com/omar");
  await about.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("About you is saved.")).toBeVisible();
  expect(backend.profileSaves).toEqual([
    { about: { ...EMPTY_PROFILE.about, headline: "Backend Engineer", links: ["github.com/omar"] } },
  ]);

  const wishes = section(page, "What I'm looking for");
  await expect(wishes.getByText("Only for you.")).toBeVisible();
  await wishes.getByLabel("Expected salary").fill("40000");
  await wishes.getByLabel("Currency").fill("egp");
  await wishes.getByLabel("Remote").check();
  await wishes.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("What I'm looking for is saved.")).toBeVisible();
  expect(backend.profileSaves[1]).toEqual({
    wishes: { ...EMPTY_PROFILE.wishes, salary: 40000, currency: "EGP", ways: ["remote"] },
  });
  await page.reload();
  await expect(about.getByLabel("Headline")).toHaveValue("Backend Engineer");
});

test("saving one section keeps what's typed in another", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await open(page);
  await section(page, "About you").getByLabel("City").fill("Giza");
  await section(page, "Skills").getByLabel("Skills", { exact: true }).fill("Python, C++");
  await section(page, "Skills").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Skills are saved.")).toBeVisible();
  await expect(section(page, "Skills").getByRole("button", { name: "Remove C++" })).toBeVisible();
  await expect(section(page, "About you").getByLabel("City")).toHaveValue("Giza");
});

test("adding, editing and removing a job", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page);
  const work = section(page, "Work experience");
  await work.getByRole("button", { name: "Add a job" }).click();
  await work.getByRole("button", { name: "Save" }).click();
  await expect(work.getByText("Add a job title or a company.")).toBeVisible();
  await work.getByLabel("Job title").fill("Data Engineer");
  await work.getByRole("button", { name: "Save" }).click();
  await expect(work.getByText("Data Engineer")).toBeVisible();

  await work.getByRole("button", { name: "Edit Data Engineer" }).click();
  await work.getByLabel("Company").fill("Nile Pay");
  await work.getByRole("button", { name: "Save" }).click();
  await expect(work.getByText("Nile Pay")).toBeVisible();
  expect(backend.profile.work).toMatchObject([{ title: "Data Engineer", company: "Nile Pay" }]);

  page.once("dialog", (d) => d.accept());
  await work.getByRole("button", { name: "Remove Data Engineer, Nile Pay" }).click();
  await expect(work.getByText("Data Engineer")).toBeHidden();
  expect(backend.profile.work).toEqual([]);
});

test("filling from a CV adds only what the person ticks", async ({ page, signIn, backend }) => {
  backend.cvs = [MY_CV];
  backend.fillFinds = FOUND;
  backend.profile.about.city = "Giza";
  backend.profile.work = [{ ...job("Backend Engineer", "Nile Pay"), id: "a" }];
  await signIn(JOB_SEEKER);
  await open(page);
  const fill = section(page, "Fill from my CV");
  await expect(fill.getByText("Google's AI reads this CV without your name or contact details.")).toBeVisible();
  await expect(fill.getByRole("link", { name: /Privacy policy/ })).toBeVisible();
  await fill.getByRole("button", { name: "Fill from my CV" }).click();
  await expect(fill.getByText("Reading your CV…")).toBeVisible();
  expect(backend.fillRequests).toEqual([{ cv_id: MY_CV.id, cv_consent: "2026-12-30" }]);

  // Nothing the profile already has is replaced unless the person says so.
  await expect(fill.getByLabel("Use this city")).not.toBeChecked();
  await expect(fill.getByText("Replaces: Giza")).toBeVisible();
  await expect(fill.getByLabel("Use this headline")).toBeChecked();
  await expect(fill.getByText("Already in your profile")).toHaveCount(1);
  expect(backend.profileSaves).toEqual([]);

  await fill.getByLabel("Use this phone").uncheck();
  await fill.getByLabel("Headline", { exact: true }).fill("Senior Backend Engineer");
  await fill.getByLabel("Docker").uncheck();
  await fill.getByRole("button", { name: "Edit Junior Developer, Delta Soft" }).click();
  await fill.getByLabel("Job title").fill("Developer");
  await fill.getByRole("button", { name: "Add to my profile" }).click();
  await expect(page.getByText("Added to your profile.")).toBeVisible();
  expect(backend.profileSaves).toEqual([
    {
      about: { headline: "Senior Backend Engineer" },
      work: [{ id: "", title: "Developer", company: "Delta Soft", start: "Jan 2022", end: "Present", details: "Built payment APIs.\nLed two engineers." }],
      skills: { skills: ["Python"] },
    },
  ]);
  await expect(section(page, "Work experience").getByText("Developer", { exact: true })).toBeVisible();
  await expect(section(page, "About you").getByLabel("Headline")).toHaveValue("Senior Backend Engineer");
});

test("suggestions can be discarded, and a CV we can't read says so", async ({ page, signIn, backend }) => {
  backend.cvs = [MY_CV];
  backend.profile.fill = FOUND;
  await signIn(JOB_SEEKER);
  await open(page);
  const fill = section(page, "Fill from my CV");
  await fill.getByRole("button", { name: "Discard" }).click();
  await expect(fill.getByRole("button", { name: "Fill from my CV" })).toBeVisible();
  expect(backend.profile.work).toEqual([]);

  backend.fillFinds = { ...FOUND!, status: "failed", suggested: null, error: "This file has no text we can read." };
  await fill.getByRole("button", { name: "Fill from my CV" }).click();
  await expect(fill.getByText("This file has no text we can read.")).toBeVisible();
  await expect(fill.getByRole("button", { name: "Fill from my CV" })).toBeVisible();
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
  await expect(page.getByText("Google's AI is busy")).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Fill from my CV" })).toBeVisible();
});

test("without a CV, the page says where to add one", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await open(page);
  await section(page, "Fill from my CV").getByRole("link", { name: "Upload a CV" }).click();
  await expect(page).toHaveURL("/me");
});

test("clearing the profile empties every section", async ({ page, signIn, backend }) => {
  backend.profile.about.headline = "Backend Engineer";
  backend.profile.wishes.salary = 40000;
  await signIn(JOB_SEEKER);
  await open(page);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Clear my profile" }).click();
  await expect(page.getByText("Your profile is empty.")).toBeVisible();
  await expect(section(page, "About you").getByLabel("Headline")).toHaveValue("");
  await expect(section(page, "What I'm looking for").getByLabel("Expected salary")).toHaveValue("");
});

test("skills are added with Enter, and removed one by one", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await open(page);
  const skills = section(page, "Skills");
  const input = skills.getByLabel("Languages", { exact: true }).and(page.getByRole("textbox"));
  await input.fill("Arabic");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await input.fill("arabic");
  await input.press("Enter");
  await input.fill("English");
  await input.press("Enter");
  await skills.getByRole("button", { name: "Remove Arabic" }).click();
  await skills.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Skills are saved.")).toBeVisible();
  expect(backend.profileSaves).toEqual([{ skills: { skills: [], languages: ["English"], certificates: [] } }]);
});
