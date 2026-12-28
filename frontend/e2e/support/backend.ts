import { test as base, expect, type Page, type Route } from "@playwright/test";
import type { Analytics, Candidate, CandidateStage, JobDetail, Me, Overview } from "../../src/api/client";
import { PEOPLE, makeAnalytics, makeJob, makeMe } from "../../src/test/fixtures";
import { SUPABASE_URL } from "./env";

/**
 * An in-memory stand-in for Supabase auth and the Orbit Talent API.
 * Every request the app makes is answered here; anything unexpected is recorded in
 * `unhandled` and fails the test, so the mocks can't silently drift from the app.
 */
export const PASSWORD = "correct-horse-battery";

export interface Account {
  email: string;
  name: string;
  me: Me;
}

export const RECRUITER: Account = {
  email: "sara@example.com",
  name: "Sara Test",
  me: makeMe({ email: "sara@example.com", account_type: "hr" }),
};
export const JOB_SEEKER: Account = {
  email: "omar@example.com",
  name: "Omar Test",
  me: makeMe({
    user_id: "00000000-0000-4000-8000-000000000002",
    email: "omar@example.com",
    account_type: "candidate",
    workspace: null,
  }),
};

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** A well-formed (unsigned) JWT: supabase-js reads its claims but never verifies it. */
function accessToken(a: Account): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    b64url({ alg: "HS256", typ: "JWT" }),
    b64url({
      sub: a.me.user_id,
      email: a.email,
      role: "authenticated",
      aud: "authenticated",
      iat: now,
      exp: now + 3600,
      app_metadata: { account_type: a.me.account_type },
      user_metadata: { name: a.name },
    }),
    "e2e-signature",
  ].join(".");
}

function authUser(a: Account, newEmail?: string) {
  return {
    ...(newEmail ? { new_email: newEmail, email_change_sent_at: "2026-12-27T00:00:00Z" } : {}),
    id: a.me.user_id,
    aud: "authenticated",
    role: "authenticated",
    email: a.email,
    email_confirmed_at: "2026-12-26T00:00:00Z",
    app_metadata: { provider: "email", account_type: a.me.account_type },
    user_metadata: { name: a.name },
    identities: [{ id: a.me.user_id, provider: "email" }],
    created_at: "2026-12-26T00:00:00Z",
  };
}

export class MockBackend {
  accounts: Account[] = [RECRUITER, JOB_SEEKER];
  signedIn: Account | null = null;
  job: JobDetail = { ...makeJob(), criteria: null };
  candidates: Candidate[] = PEOPLE.map((c) => ({ ...c }));
  analytics: Analytics = makeAnalytics();
  stageChanges: { id: number; stage: CandidateStage }[] = [];
  /** Addresses a password reset link was requested for. */
  resetRequests: string[] = [];
  /** New addresses the signed-in person asked to change to (pending confirmation). */
  emailChanges: string[] = [];
  unhandled: string[] = [];

  async install(page: Page) {
    await page.route(`${SUPABASE_URL}/**`, (r) => this.auth(r));
    await page.route(/\/api\//, (r) => this.api(r));
  }

  private async auth(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "POST" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const { email, password } = req.postDataJSON() as { email: string; password: string };
      const account = this.accounts.find((a) => a.email === email);
      if (!account || password !== PASSWORD) {
        return route.fulfill({
          status: 400,
          json: { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" },
        });
      }
      this.signedIn = account;
      const now = Math.floor(Date.now() / 1000);
      return route.fulfill({
        json: {
          access_token: accessToken(account),
          token_type: "bearer",
          expires_in: 3600,
          expires_at: now + 3600,
          refresh_token: "e2e-refresh-token",
          user: authUser(account),
        },
      });
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/recover") {
      this.resetRequests.push((req.postDataJSON() as { email: string }).email);
      return route.fulfill({ json: {} });
    }
    if (req.method() === "PUT" && url.pathname === "/auth/v1/user" && this.signedIn) {
      const { email } = req.postDataJSON() as { email?: string };
      if (email) this.emailChanges.push(email);
      return route.fulfill({ json: authUser(this.signedIn, this.emailChanges.at(-1)) });
    }
    if (url.pathname === "/auth/v1/user" && this.signedIn)
      return route.fulfill({ json: authUser(this.signedIn, this.emailChanges.at(-1)) });
    if (url.pathname === "/auth/v1/logout") {
      this.signedIn = null;
      return route.fulfill({ status: 204, body: "" });
    }
    return this.miss(route);
  }

  private async api(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = req.method();
    if (method === "GET" && path === "/health") {
      return route.fulfill({ json: { status: "ok", environment: "test", llm_enabled: true } });
    }
    const bearer = req.headers()["authorization"];
    if (!this.signedIn || !bearer?.startsWith("Bearer ")) {
      return route.fulfill({ status: 401, json: { detail: "Not signed in" } });
    }

    if (method === "GET" && path === "/me") return route.fulfill({ json: this.signedIn.me });

    // --- recruiter
    if (method === "GET" && path === "/hr/analytics/overview") return route.fulfill({ json: this.overview() });
    if (method === "GET" && path === "/hr/jobs") return route.fulfill({ json: [this.jobSummary()] });
    if (method === "GET" && path === `/hr/jobs/${this.job.id}`) return route.fulfill({ json: this.jobDetail() });
    if (method === "GET" && path === `/hr/jobs/${this.job.id}/candidates`) {
      return route.fulfill({ json: this.candidates, headers: { "X-Total-Count": String(this.candidates.length) } });
    }
    if (method === "GET" && path === `/hr/jobs/${this.job.id}/analytics`) return route.fulfill({ json: this.analytics });
    const stage = /^\/hr\/candidates\/(\d+)\/stage$/.exec(path);
    if (method === "PATCH" && stage) {
      const id = Number(stage[1]);
      const body = req.postDataJSON() as { stage: CandidateStage };
      const c = this.candidates.find((x) => x.id === id);
      if (!c) return route.fulfill({ status: 404, json: { detail: "Candidate not found" } });
      c.stage = body.stage;
      this.stageChanges.push({ id, stage: body.stage });
      return route.fulfill({ json: c });
    }

    // --- job seeker (CV coach)
    if (method === "GET" && path === "/me/cvs") return route.fulfill({ json: [] });
    if (method === "GET" && path === "/me/coach/usage") {
      return route.fulfill({
        json: { assessments_used: 0, assessments_limit: 10, tailorings_used: 0, tailorings_limit: 5, period: "2026-12" },
      });
    }
    if (method === "GET" && path === "/me/assessments") return route.fulfill({ json: [] });

    return this.miss(route);
  }

  private miss(route: Route) {
    const req = route.request();
    this.unhandled.push(`${req.method()} ${req.url()}`);
    return route.fulfill({ status: 501, json: { detail: "Not mocked in e2e/support/backend.ts" } });
  }

  private jobSummary() {
    return { ...this.job, candidate_count: this.candidates.length };
  }
  private jobDetail(): JobDetail {
    return { ...this.job, candidate_count: this.candidates.length };
  }
  private overview(): Overview {
    const scores = this.candidates.map((c) => c.overall_score).filter((s): s is number => s != null);
    return {
      total_jobs: 1,
      active_jobs: 1,
      total_candidates: this.candidates.length,
      total_hired: 0,
      total_rejected: this.candidates.filter((c) => c.stage === "rejected").length,
      avg_overall_score: scores.reduce((a, b) => a + b, 0) / scores.length,
      top_missing_skills: this.analytics.skill_gaps,
      by_country: {},
      jobs: [
        {
          id: this.job.id,
          title: this.job.title,
          status: this.job.status,
          total_candidates: this.candidates.length,
          hired: 0,
          rejected: 1,
          avg_overall_score: null,
        },
      ],
    };
  }
}

/** `backend` is installed on the page before each test; `signIn` goes through the real form. */
export const test = base.extend<{ backend: MockBackend; signIn: (a?: Account) => Promise<void> }>({
  backend: async ({ page }, use) => {
    const backend = new MockBackend();
    await backend.install(page);
    await use(backend);
    expect(backend.unhandled, "requests the mock backend doesn't know about").toEqual([]);
  },
  signIn: async ({ page, backend: _backend }, use) => {
    await use(async (a = RECRUITER) => {
      await page.goto("/signin");
      await page.getByLabel("Email").fill(a.email);
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      await page.getByRole("button", { name: /^Sign in/ }).click();
      await page.waitForURL(a.me.account_type === "hr" ? "**/app" : "**/me");
    });
  },
});
export { expect };
