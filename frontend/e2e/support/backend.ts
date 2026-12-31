import { createHash } from "node:crypto";
import { test as base, expect, type Page, type Route } from "@playwright/test";
import type { AboutYou, AccountType, Analytics, Assessment, CV, Candidate, CandidateProfile, CandidateStage, ContactMessage, CvChoices, CvMaker, Device, Guide, JobDetail, Me, Overview, Wording, WordingPart } from "../../src/api/client";
import { PEOPLE, makeAnalytics, makeJob, makeMe } from "../../src/test/fixtures";
import { GOOGLE_CLIENT_ID, SUPABASE_URL, TURNSTILE_SITE_KEY } from "./env";
import { googleScript } from "./google";
import { turnstileScript } from "./turnstile";

/**
 * An in-memory stand-in for Supabase auth and the Orbit Talent API.
 * Every request the app makes is answered here; anything unexpected is recorded in
 * `unhandled` and fails the test, so the mocks can't silently drift from the app.
 */
export const PASSWORD = "correct-horse-battery";
/** When someone who deleted their account can join again. */
export const REJOIN_FROM = "2027-01-05T12:00:00+00:00";
/** The code in the email that confirms deleting an account. */
export const EMAILED_CODE = "482913";
/** What the link in the confirmation email carries. */
export const LINK_TOKEN = "e2e-link";

export interface Account {
  email: string;
  name: string;
  me: Me;
  /** How they sign in; Supabase keeps this list. Email and password unless set. */
  providers?: string[];
  /** The side picked on the sign-up form, before the email was confirmed. */
  picked?: AccountType;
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
    name: "Omar Test",
    account_type: "candidate",
    workspace: null,
  }),
};

/** Someone Orbit Talent has never seen, as they come back from Google: no side chosen yet. */
export const newcomer = (): Account => ({
  email: "nour@example.com",
  name: "Nour Test",
  providers: ["google"],
  me: makeMe({
    user_id: "00000000-0000-4000-8000-000000000003",
    email: "nour@example.com",
    name: "Nour Test",
    account_type: null,
    needs_account_type: true,
    workspace: null,
  }),
});

/** Someone who typed their address on the sign-up form and was emailed a link. */
export const invited = (picked: AccountType = "candidate"): Account => {
  const person = newcomer();
  return { ...person, name: "", picked, providers: ["email"], me: { ...person.me, name: "", needs_password: true } };
};

/** Someone who confirmed their email and still has step 2 of joining to do. */
export const joining = (): Account => ({
  ...JOB_SEEKER,
  me: { ...JOB_SEEKER.me, needs_about_you: true, welcomed: false },
});

export const EMPTY_PROFILE: CandidateProfile = {
  about: { headline: "", city: "", country: "", phone: "", phone2: "", portfolio: "", links: [], summary: "", level: "", years: null },
  work: [],
  education: [],
  skills: { skills: [], languages: [], certificates: [] },
  projects: [],
  achievements: [],
  wishes: { search: "", types: [], roles: [], places: [], ways: [], relocate: "", start: "", salary: null, currency: "", visa: "" },
  personal: { birth: "", gender: "", nationality: "", military: "", marital: "", licence: "" },
  photo: "",
  sharing: { on: false, slug: "", show: ["photo", "place", "links", "work", "education", "skills", "projects", "achievements", "wishes"] },
  fill: null,
};

export const MY_CV: CV = {
  id: 7,
  label: "Backend CV",
  filename: "omar.pdf",
  kind: "pdf",
  size_bytes: 52_000,
  page_count: 2,
  parse_status: "parsed",
  parse_error: "",
  derived_from_id: null,
  made: null,
  created_at: "2026-12-28T09:00:00Z",
  waiting: null,
};

/** What Omar's profile offers a CV. */
export const MAKER: CvMaker = {
  contact: [
    { id: "phone", title: "+20 100 555 0101", note: "" },
    { id: "place", title: "Cairo, Egypt", note: "" },
    { id: "links", title: "linkedin.com/in/omar-test", note: "" },
  ],
  parts: [
    { id: "summary", items: [] },
    {
      id: "work",
      items: [
        { id: "work:a", title: "Backend Engineer", note: "Nile Pay · Jan 2022 – Present" },
        { id: "work:b", title: "Junior Developer", note: "Delta Soft · Feb 2019 – Dec 2021" },
        { id: "work:c", title: "مطوّر متدرب", note: "شركة النيل · Jun 2018 – Dec 2018" },
      ],
    },
    { id: "education", items: [{ id: "education:c", title: "Computer Science", note: "Cairo University" }] },
    { id: "skills", items: [] },
  ],
  personal: [
    { id: "birth", title: "12 Apr 1995", note: "" },
    { id: "nationality", title: "Egypt", note: "" },
  ],
  missing: [],
  choices: { design: "modern", colour: "navy", lang: "en", hide: [], personal: [] },
};

const daysBack = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
export const DEVICES: Device[] = [
  { id: "00000000-0000-4000-9000-000000000001", browser: "Chrome", system: "Windows", country: "EG", last_active: daysBack(0), current: true },
  { id: "00000000-0000-4000-9000-000000000002", browser: "Safari", system: "iPhone", country: "EG", last_active: daysBack(2), current: false },
  { id: "00000000-0000-4000-9000-000000000003", browser: null, system: null, country: null, last_active: daysBack(21), current: false },
];

/** One orange dot, as a photo. */
export const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** A well-formed (unsigned) JWT: supabase-js reads its claims but never verifies it. */
function accessToken(a: Account, method = "password"): string {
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
      user_metadata: { name: a.name, account_type: a.picked },
      amr: [{ method, timestamp: now }],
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
    app_metadata: {
      provider: (a.providers ?? ["email"])[0],
      providers: a.providers ?? ["email"],
      account_type: a.me.account_type,
    },
    user_metadata: { name: a.name, account_type: a.picked },
    identities: (a.providers ?? ["email"]).map((provider) => ({ id: a.me.user_id, provider })),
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
  /** The signed-in person's password; changing it in Settings changes this. */
  password = PASSWORD;
  /** Which sign-outs were asked for: "local", "others" or "global". */
  signOuts: (string | null)[] = [];
  devices = DEVICES;
  devicesFail = false;
  /** Messages from the Help page, and whether they came with a sign-in. */
  messages: (ContactMessage & { signedIn: boolean })[] = [];
  /** What the server answers a message with instead of taking it. */
  contactFails: number | null = null;
  /** The next sign-out fails, as when the connection drops. */
  signOutFails = false;
  /** What was saved in Settings. */
  detailChanges: Record<string, string>[] = [];
  /** Downloads of a person's data. */
  exports = 0;
  exportFails = false;
  /** Addresses a code was emailed to. */
  codesSent: string[] = [];
  /** Accounts deleted for good. */
  deleted: string[] = [];
  /** Emails that can't join again yet. */
  waiting = new Set<string>();
  /** The next deletion fails, as when Supabase is down. */
  deletionFails = false;
  /** Why the database refuses a new account (migration 0014), before Supabase emails a link. */
  refusesNewAccount: string | null = null;
  /** Why the API refuses one, when Supabase let it through. */
  meConflict: string | null = null;
  /** What email sign-up sent to Supabase. */
  signUps: { email: string; data: Record<string, unknown> }[] = [];
  /** Whose link LINK_TOKEN is. It works once. */
  link: Account | null = null;
  /** Details sent with the first password. */
  joined: Record<string, unknown>[] = [];
  /** Saving the side fails once, as when the connection drops. */
  accountTypeFails = false;
  /** Why the database refuses to change someone's email to an address. */
  refusesNewEmail: string | null = null;
  /** What Cloudflare makes of this visitor. */
  human: "passes" | "asks" | "fails" | "blocked" = "passes";
  private humanAnswers = new Set<string>();
  /** What people chose when Orbit Talent asked which side they're on. */
  accountTypeChoices: { account_type: AccountType; cv_consent?: string }[] = [];
  /** Who picks their account in Google's window. null: they close the window. */
  google: Account | null = newcomer();
  /** What happens to Google's script: an ad blocker or a company network can stop it. */
  googleScript: "loads" | "blocked" = "loads";
  /** Supabase turns the Google sign-in down (for example, Google isn't switched on there). */
  googleRefused = false;
  cvs: CV[] = [];
  profile: CandidateProfile = structuredClone(EMPTY_PROFILE);
  /** What was sent to the profile, in order. */
  profileSaves: Record<string, unknown>[] = [];
  shareRequests: { on: boolean; show?: string[]; consent?: string }[] = [];
  /** Saving the profile doesn't work, as when the connection drops. */
  profileSaveFails = false;
  /** What reading a CV finds. null: it's still reading. */
  fillFinds: CandidateProfile["fill"] = null;
  fillRequests: { cv_id: number; cv_consent: string }[] = [];
  /** What step 2 of joining sent, one part at a time. */
  aboutYou: (AboutYou & { cv_consent: string })[] = [];
  /** Steps of the guide that these mocks can't work out themselves. */
  guide: Pick<Guide, "check" | "tailor" | "assessment_id"> = { check: false, tailor: false, assessment_id: null };
  maker: CvMaker = structuredClone(MAKER);
  /** The choices each preview was made with, in order. */
  previews: CvChoices[] = [];
  previewFails = false;
  leftOut: string[] = [];
  /** The choices of each CV downloaded or saved. */
  downloads: CvChoices[] = [];
  /** Set: saving a made CV is refused with this message. */
  saveRefused = "";
  /** What AI improved so far. Its parts follow the profile, like the server's. */
  wording: Omit<Wording, "parts"> = { status: "ready", error: "", waiting: null, used: 0, limit: 10, websites: null };
  worded: Record<string, WordingPart> = {};
  /** The next answers of the AI: improved words by part. "" means no better version. */
  better: Record<string, string> = {};
  questions: Record<string, string> = {};
  /** Parts with private details, which never go to the AI. */
  privateParts: string[] = [];
  /** How many times the page asks in vain before the improved words are there. */
  wordingTakes = 0;
  improveRequests: { cv_consent: string }[] = [];
  assessments: Assessment[] = [];
  /** Names of the CV files sent. */
  uploads: string[] = [];
  uploadFails = false;
  unhandled: string[] = [];

  /** For every tab: one that slipped through would reach a real API running on this computer. */
  async install(page: Page) {
    const tabs = page.context();
    await tabs.route("https://accounts.google.com/**", (r) => {
      if (r.request().url() !== "https://accounts.google.com/gsi/client?hl=en") return this.miss(r);
      if (this.googleScript === "blocked") return r.abort("blockedbyclient");
      return r.fulfill({ contentType: "text/javascript", body: googleScript({ closesWindow: !this.google }) });
    });
    await tabs.route("https://challenges.cloudflare.com/**", (r) => {
      if (this.human === "blocked") return r.abort("blockedbyclient");
      return r.fulfill({ contentType: "text/javascript", body: turnstileScript(this.human, TURNSTILE_SITE_KEY) });
    });
    await tabs.route(`${SUPABASE_URL}/**`, (r) => this.auth(r));
    await tabs.route(/\/api\//, (r) => this.api(r));
  }

  /** As Supabase does with its CAPTCHA protection on: these need an answer that wasn't used before. */
  private passedAsHuman(url: URL, body: { gotrue_meta_security?: { captcha_token?: string } } | null): boolean {
    const grant = url.searchParams.get("grant_type");
    const checked = ["signup", "recover", "resend", "otp"].some((p) => url.pathname === `/auth/v1/${p}`) || grant === "password";
    if (!checked) return true;
    const answer = body?.gotrue_meta_security?.captcha_token ?? "";
    if (!answer.startsWith("human-") || this.humanAnswers.has(answer)) return false;
    this.humanAnswers.add(answer);
    return true;
  }

  private async auth(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "POST" && !this.passedAsHuman(url, req.postDataJSON())) {
      return route.fulfill({
        status: 400,
        json: { code: 400, error_code: "captcha_failed", msg: "captcha protection: request disallowed" },
      });
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const { email, password } = req.postDataJSON() as { email: string; password: string };
      const account = this.accounts.find((a) => a.email === email);
      if (!account || password !== this.password) {
        return route.fulfill({
          status: 400,
          json: { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" },
        });
      }
      return this.startSession(route, account);
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "id_token") {
      const body = req.postDataJSON() as { provider: string; id_token: string; nonce: string };
      const claims = JSON.parse(Buffer.from(body.id_token.split(".")[1], "base64url").toString()) as Record<string, string>;
      // As Supabase does: Google's token has to carry the hash of the code this page kept.
      const nonceMatches = !!body.nonce && createHash("sha256").update(body.nonce).digest("hex") === claims.nonce;
      if (this.googleRefused || body.provider !== "google" || claims.aud !== GOOGLE_CLIENT_ID || !nonceMatches) {
        return route.fulfill({
          status: 400,
          json: { code: 400, error_code: "validation_failed", msg: "Provider google could not be verified" },
        });
      }
      if (this.refusesNewAccount) return this.refuseNewAccount(route);
      return this.startSession(route, this.google!);
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token" && this.signedIn) {
      return this.startSession(route, this.signedIn);
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/signup") {
      const { email, data, password } = req.postDataJSON() as { email: string; data: Record<string, unknown>; password: string };
      expect(password).toMatch(/^[0-9a-f]{64}$/); // One that nobody knows.
      this.signUps.push({ email, data });
      if (this.refusesNewAccount) return this.refuseNewAccount(route);
      // No session: the person has to open the link in their email first.
      return route.fulfill({ json: { ...authUser({ ...newcomer(), email, providers: ["email"] }), email_confirmed_at: null } });
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/recover") {
      this.resetRequests.push((req.postDataJSON() as { email: string }).email);
      return route.fulfill({ json: {} });
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/otp") {
      const { email, create_user } = req.postDataJSON() as { email: string; create_user: boolean };
      expect(create_user).toBe(false);
      this.codesSent.push(email);
      return route.fulfill({ json: {} });
    }
    if (req.method() === "POST" && url.pathname === "/auth/v1/verify") {
      const { email, token, type, token_hash } = req.postDataJSON() as Record<"email" | "token" | "type" | "token_hash", string>;
      if (token_hash === LINK_TOKEN && type === "email" && this.link) {
        const person = this.link;
        this.link = null;
        return this.startSession(route, person);
      }
      const account = this.accounts.find((a) => a.email === email);
      if (!account || type !== "email" || token !== EMAILED_CODE || !this.codesSent.includes(email)) {
        return route.fulfill({
          status: 403,
          json: { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" },
        });
      }
      return route.fulfill({ json: this.session(account, "otp") });
    }
    if (req.method() === "PUT" && url.pathname === "/auth/v1/user" && this.signedIn) {
      const { email, password, current_password, data } = req.postDataJSON() as Record<string, string | undefined>;
      if (email) this.emailChanges.push(email);
      if (data && typeof data === "object") {
        this.joined.push(data);
        const { name } = data as { name: string };
        this.signedIn = { ...this.signedIn, name, me: { ...this.signedIn.me, name } };
      }
      if (password && this.signedIn.me.needs_password) {
        this.password = password;
        this.signedIn.me.needs_password = false;
      } else if (password) {
        // As Supabase answers with "Require current password when changing password" on.
        const problem =
          current_password === undefined && password === this.password
            ? { status: 422, code: "same_password" }
            : current_password !== this.password
            ? { status: 400, code: "current_password_invalid" }
            : password === current_password
              ? { status: 422, code: "same_password" }
              : null;
        if (problem) {
          return route.fulfill({
            status: problem.status,
            json: { code: problem.status, error_code: problem.code, msg: "Current password required when setting new password." },
          });
        }
        this.password = password;
      }
      return route.fulfill({ json: authUser(this.signedIn, this.emailChanges.at(-1)) });
    }
    if (url.pathname === "/auth/v1/user" && this.signedIn)
      return route.fulfill({ json: authUser(this.signedIn, this.emailChanges.at(-1)) });
    if (url.pathname === "/auth/v1/logout") {
      if (this.signOutFails) {
        this.signOutFails = false;
        return route.fulfill({ status: 500, json: { code: 500, msg: "Something broke" } });
      }
      const scope = url.searchParams.get("scope");
      this.signOuts.push(scope);
      if (scope !== "others") this.signedIn = null;
      return route.fulfill({ status: 204, body: "" });
    }
    return this.miss(route);
  }

  private contact(route: Route, signedIn: boolean) {
    if (this.contactFails) return route.fulfill({ status: this.contactFails, json: { detail: "Not now" } });
    this.messages.push({ ...(route.request().postDataJSON() as ContactMessage), signedIn });
    return route.fulfill({ status: 204, body: "" });
  }

  /** Supabase's own answer when the "Before User Created" hook refuses. */
  private refuseNewAccount(route: Route) {
    return route.fulfill({ status: 409, json: { code: "unknown", message: this.refusesNewAccount } });
  }

  private startSession(route: Route, account: Account) {
    this.signedIn = account;
    return route.fulfill({ json: this.session(account) });
  }

  private session(account: Account, method?: string) {
    return {
      access_token: accessToken(account, method),
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: "e2e-refresh-token",
      user: authUser(account),
    };
  }

  private async api(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = req.method();
    if (method === "GET" && path === "/health") {
      return route.fulfill({ json: { status: "ok", environment: "test", llm_enabled: true } });
    }
    if (method === "GET" && path.startsWith("/public/profiles/")) return this.publicApi(route, path);
    if (method === "POST" && path === "/contact") return this.contact(route, false);
    const bearer = req.headers()["authorization"];
    if (!this.signedIn || !bearer?.startsWith("Bearer ")) {
      return route.fulfill({ status: 401, json: { detail: "Not signed in" } });
    }

    if (method === "DELETE" && path === "/me/account") {
      const claims = JSON.parse(Buffer.from(bearer.split(".")[1], "base64url").toString()) as {
        amr: { method: string }[];
      };
      if (claims.amr[0].method !== "otp") {
        return route.fulfill({ status: 403, json: { detail: "Enter the code we email you to delete your account." } });
      }
      if (this.deletionFails) {
        this.deletionFails = false;
        return route.fulfill({
          status: 503,
          json: { detail: "We couldn't delete your account right now. Nothing was removed; try again." },
        });
      }
      this.deleted.push(this.signedIn.email);
      this.waiting.add(this.signedIn.email);
      return route.fulfill({ status: 204, body: "", headers: { "X-Rejoin-From": REJOIN_FROM } });
    }
    if (this.waiting.has(this.signedIn.email)) {
      return route.fulfill({
        status: 410,
        json: { detail: "This account was deleted. You can join again with the same email after 7 days." },
        headers: { "X-Rejoin-From": REJOIN_FROM },
      });
    }

    if (path === "/me" && this.meConflict)
      return route.fulfill({ status: 409, json: { detail: this.meConflict } });
    if (method === "GET" && path === "/me") return route.fulfill({ json: this.signedIn.me });
    if (method === "PATCH" && (path === "/me" || path === "/hr/workspace")) {
      const change = req.postDataJSON() as Record<string, string>;
      this.detailChanges.push(change);
      const me = this.signedIn.me;
      this.signedIn = {
        ...this.signedIn,
        me: path === "/me" ? { ...me, ...change } : { ...me, workspace: { ...me.workspace!, ...change } },
      };
      return route.fulfill({ json: path === "/me" ? this.signedIn.me : this.signedIn.me.workspace });
    }
    if (method === "POST" && path === "/me/email-check") {
      if (this.refusesNewEmail) return route.fulfill({ status: 409, json: { detail: this.refusesNewEmail } });
      return route.fulfill({ status: 204, body: "" });
    }
    if (method === "POST" && path === "/me/contact") return this.contact(route, true);
    if (path.startsWith("/me/devices")) {
      if (this.devicesFail) return route.fulfill({ status: 503, json: { detail: "Try again shortly." } });
      if (method === "GET") return route.fulfill({ json: this.devices });
      this.devices = this.devices.filter((d) => !path.endsWith(d.id));
      return route.fulfill({ status: 204, body: "" });
    }
    if (method === "GET" && path === "/me/export") {
      if (this.exportFails) {
        return route.fulfill({ status: 503, json: { detail: "We couldn't collect your files right now. Please try again shortly." } });
      }
      this.exports++;
      return route.fulfill({ contentType: "application/zip", body: "PK" });
    }

    if (method === "POST" && path === "/me/account-type") {
      const choice = req.postDataJSON() as { account_type: AccountType; cv_consent?: string };
      if (choice.account_type === "candidate" && !choice.cv_consent) {
        return route.fulfill({ status: 422, json: { detail: "Agree to how your CV is used first." } });
      }
      if (this.accountTypeFails) {
        this.accountTypeFails = false;
        return route.fulfill({ status: 503, json: { detail: "Try again shortly." } });
      }
      this.accountTypeChoices.push(choice);
      this.signedIn.me = {
        ...this.signedIn.me,
        account_type: choice.account_type,
        needs_account_type: false,
        needs_about_you: choice.account_type === "candidate",
        welcomed: false,
        workspace: choice.account_type === "hr" ? RECRUITER.me.workspace : null,
      };
      return route.fulfill({ json: { account_type: choice.account_type, refresh_session: true } });
    }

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
    if (method === "GET" && path === "/me/cvs") return route.fulfill({ json: this.cvs });
    if (method === "POST" && path === "/me/cvs") {
      if (this.uploadFails) return route.fulfill({ status: 422, json: { detail: "This file has no text we can read." } });
      this.uploads.push(/filename="([^"]+)"/.exec(req.postDataBuffer()!.toString("latin1"))![1]);
      this.cvs = [...this.cvs, MY_CV];
      return route.fulfill({ status: 201, json: MY_CV });
    }
    if (method === "GET" && path === "/me/cv-maker") {
      const made = this.cvs.find((c) => c.id === Number(url.searchParams.get("cv_id")))?.made;
      return route.fulfill({ json: { ...this.maker, choices: made ?? this.maker.choices } });
    }
    if (path === "/me/cv-maker/wording" || path === "/me/cv-maker/websites") return this.wordingApi(route, method, path);
    if (method === "POST" && path === "/me/cv-maker/preview") {
      this.previews.push(req.postDataJSON() as CvChoices);
      if (this.previewFails) return route.fulfill({ status: 503, json: { detail: "A lot of CVs are being made right now. Try again in a minute." } });
      return route.fulfill({ json: { page_count: 1, pages: [PHOTO.toString("base64")], left_out: this.leftOut } });
    }
    if (method === "POST" && path === "/me/cv-maker/file") {
      this.downloads.push(req.postDataJSON() as CvChoices);
      return route.fulfill({
        contentType: "application/pdf",
        body: "%PDF",
        headers: { "Content-Disposition": `attachment; filename="CV.pdf"; filename*=UTF-8''${encodeURIComponent("عمر - CV.pdf")}` },
      });
    }
    if (method === "POST" && path === "/me/cvs/made") {
      if (this.saveRefused) return route.fulfill({ status: 409, json: { detail: this.saveRefused } });
      const made = req.postDataJSON() as CvChoices;
      const cv = { ...MY_CV, id: 20 + this.cvs.length, label: `${made.design[0].toUpperCase()}${made.design.slice(1)} CV`, filename: "Omar - CV.pdf", made };
      this.cvs = [cv, ...this.cvs];
      return route.fulfill({ status: 201, json: cv });
    }
    if (method === "PUT" && path === "/me/about-you") return this.aboutYouApi(route);
    if (method === "GET" && path === "/me/guide") {
      const { work, education, skills, sharing } = this.profile;
      return route.fulfill({
        json: { cv: this.cvs.length > 0, profile: !!(work.length || education.length || skills.skills.length), share: sharing.on, ...this.guide },
      });
    }
    if (path.startsWith("/me/profile")) return this.profileApi(route, method, path.slice("/me/profile".length));
    if (method === "GET" && path === "/me/coach/usage") {
      return route.fulfill({
        json: { assessments_used: 0, assessments_limit: 10, tailorings_used: 0, tailorings_limit: 5, improvements_used: this.wording.used, improvements_limit: 10, period: "2026-12" },
      });
    }
    if (method === "GET" && path === "/me/assessments") return route.fulfill({ json: this.assessments });

    return this.miss(route);
  }

  private wordingParts(): WordingPart[] {
    const { about, work, education, projects } = this.profile;
    const said: [string, string, string][] = [
      ["summary", "Summary", about.summary],
      ...work.map((w): [string, string, string] => [`work:${w.id}`, [w.title, w.company].filter(Boolean).join(", "), w.details]),
      ...education.map((e): [string, string, string] => [`education:${e.id}`, [e.degree, e.school].filter(Boolean).join(", "), e.details]),
      ...projects.map((p): [string, string, string] => [`projects:${p.id}`, p.name, p.details]),
    ];
    return said
      .filter(([, , text]) => text.trim())
      .map(([id, title, original]) => {
        const done = this.worded[id];
        if (done?.original === original) return done;
        const state = this.privateParts.includes(id) ? "private" : "new";
        return { id, title, original, improved: "", question: "", text: "", own: false, state };
      });
  }

  /** What may be sent to the AI is tested in backend/tests/test_cv_maker_improve.py. */
  private wordingApi(route: Route, method: string, path: string) {
    const answer = (status = 200) => route.fulfill({ status, json: { ...this.wording, parts: this.wordingParts() } });
    if (method === "PUT" && path.endsWith("websites")) {
      this.wording.websites = (route.request().postDataJSON() as { agreed: boolean }).agreed;
      return answer();
    }
    if (method === "GET") {
      if (this.wording.status === "pending" && !this.wording.waiting && this.wordingTakes-- <= 0) {
        for (const p of this.wordingParts().filter((x) => x.state === "new")) {
          const improved = this.better[p.id] ?? "";
          this.worded[p.id] = { ...p, improved, question: this.questions[p.id] ?? "", state: improved ? "improved" : "kept" };
        }
        this.wording.status = "ready";
      }
      return answer();
    }
    if (method === "POST") {
      this.improveRequests.push(route.request().postDataJSON() as { cv_consent: string });
      this.wording.used += 1;
      this.wording.status = "pending";
      return answer(202);
    }
    if (method === "PATCH") {
      const { id, own, text } = route.request().postDataJSON() as { id: string; own: boolean; text: string };
      this.worded[id] = { ...this.worded[id], own, text };
      return answer();
    }
    return this.miss(route);
  }

  /** Which answers the server refuses is tested in backend/tests/test_about_you.py. */
  private aboutYouApi(route: Route) {
    if (this.profileSaveFails) return route.fulfill({ status: 503, json: { detail: "We couldn't save this right now. Try again." } });
    const sent = route.request().postDataJSON() as MockBackend["aboutYou"][number];
    this.aboutYou.push(sent);
    const { country, city, phone, finish, cv_consent: _notice, ...personal } = sent;
    const about = Object.fromEntries(Object.entries({ country, city, phone }).filter(([, v]) => v !== undefined));
    this.profile = { ...this.profile, about: { ...this.profile.about, ...about }, personal: { ...this.profile.personal, ...personal } };
    if (finish) this.signedIn = { ...this.signedIn!, me: { ...this.signedIn!.me, needs_about_you: false } };
    return route.fulfill({ json: this.signedIn!.me });
  }

  /** What the server does is tested in backend/tests/test_profile_sharing.py; this hides a few parts. */
  private publicApi(route: Route, path: string) {
    const { sharing, fill: _fill, ...p } = this.profile;
    const [slug, photo] = path.slice("/public/profiles/".length).split("/");
    if (!sharing.on || slug !== sharing.slug) return route.fulfill({ status: 404, json: { detail: "This profile isn't public." } });
    if (photo) return route.fulfill({ contentType: "image/png", body: PHOTO });
    const has = (part: (typeof sharing.show)[number]) => sharing.show.includes(part);
    return route.fulfill({
      json: {
        ...p,
        name: JOB_SEEKER.name,
        email: has("email") ? JOB_SEEKER.email : "",
        about: has("phone") ? p.about : { ...p.about, phone: "", phone2: "" },
        wishes: has("salary") ? p.wishes : { ...p.wishes, salary: null, currency: "" },
        projects: has("projects") ? p.projects : [],
        personal: EMPTY_PROFILE.personal,
      },
    });
  }

  private profileApi(route: Route, method: string, path: string) {
    if (path === "/photo") {
      if (method === "GET") return route.fulfill({ contentType: "image/png", body: PHOTO });
      this.profile = { ...this.profile, photo: method === "PUT" ? "a1b2" : "" };
      return route.fulfill({ json: this.profile });
    }
    const body = route.request().postDataJSON() as unknown;
    if (method === "GET" && !path) {
      if (this.profile.fill?.status === "pending" && this.fillFinds) this.profile.fill = this.fillFinds;
      return route.fulfill({ json: this.profile });
    }
    if (method === "PATCH" && !path) {
      if (this.profileSaveFails) return route.fulfill({ status: 503, json: { detail: "We couldn't save this right now. Try again." } });
      this.profileSaves.push(body as Record<string, unknown>);
      this.profile = { ...this.profile, ...(body as Partial<CandidateProfile>) };
      let n = 0;
      for (const list of [this.profile.work, this.profile.education, this.profile.projects, this.profile.achievements])
        for (const item of list) item.id ||= `item-${this.profileSaves.length}-${n++}`;
      return route.fulfill({ json: this.profile });
    }
    if (method === "PUT" && path === "/sharing") {
      const asked = body as MockBackend["shareRequests"][number];
      this.shareRequests.push(asked);
      const was = this.profile.sharing;
      if (asked.on && !was.on && !asked.consent) return route.fulfill({ status: 422, json: { detail: "Agree to make your profile public first." } });
      this.profile = { ...this.profile, sharing: { on: asked.on, slug: was.slug || "abc123", show: (asked.show as typeof was.show | undefined) ?? was.show } };
      return route.fulfill({ json: this.profile });
    }
    if (method === "DELETE" && !path) {
      this.profile = structuredClone(EMPTY_PROFILE);
      return route.fulfill({ status: 204, body: "" });
    }
    if (method === "POST" && path === "/fill") {
      const asked = body as { cv_id: number; cv_consent: string };
      this.fillRequests.push(asked);
      this.profile.fill = { cv_id: asked.cv_id, status: "pending", error: "", suggested: null, waiting: null };
      return route.fulfill({ status: 202, json: this.profile });
    }
    if (method === "POST" && path === "/fill/accept") {
      const chosen = body as Partial<CandidateProfile>;
      this.profileSaves.push(chosen);
      const p = this.profile;
      this.profile = {
        ...p,
        about: { ...p.about, ...chosen.about },
        work: [...p.work, ...(chosen.work ?? []).map((w, i) => ({ ...w, id: `from-cv-${i}` }))],
        education: [...p.education, ...(chosen.education ?? []).map((e, i) => ({ ...e, id: `from-cv-e${i}` }))],
        skills: { ...p.skills, skills: [...p.skills.skills, ...(chosen.skills?.skills ?? [])] },
        fill: null,
      };
      return route.fulfill({ json: this.profile });
    }
    if (method === "DELETE" && path === "/fill") {
      this.profile.fill = null;
      return route.fulfill({ status: 204, body: "" });
    }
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

/** Opens the link in the confirmation email and presses its button. */
export async function openLink(page: Page) {
  await page.goto(`/auth/callback?token_hash=${LINK_TOKEN}&type=email`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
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
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      const { needs_account_type, account_type, needs_about_you, welcomed } = a.me;
      const seeker = needs_about_you ? "**/start" : welcomed ? "**/me" : "**/ready";
      await page.waitForURL(needs_account_type ? "**/welcome" : account_type === "hr" ? "**/app" : seeker);
    });
  },
});
export { expect };
