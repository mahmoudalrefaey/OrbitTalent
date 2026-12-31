import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: { auth: {} } }));
const { authMessage, homeFor, isEmailRefused, isUnconfirmed } = await import("./auth");
type User = NonNullable<Parameters<typeof homeFor>[0]>;

const user = (over: Partial<User>): User => ({
  id: "u",
  email: "a@example.com",
  name: "A",
  job_title: "",
  account_type: "hr",
  needs_account_type: false,
  needs_about_you: false,
  welcomed: true,
  guide_hidden: false,
  workspace: null,
  google_only: false,
  needs_password: false,
  picked_side: null,
  ...over,
});

describe("homeFor", () => {
  it("sends each kind of person to their own home", () => {
    expect(homeFor(null)).toBe("/signin");
    expect(homeFor(user({ needs_account_type: true, account_type: null }))).toBe("/welcome");
    expect(homeFor(user({ account_type: "hr" }))).toBe("/app");
    expect(homeFor(user({ account_type: "candidate" }))).toBe("/me");
    expect(homeFor(user({ account_type: "candidate", welcomed: false }))).toBe("/ready");
    expect(homeFor(user({ account_type: "candidate", welcomed: false, needs_about_you: true }))).toBe("/start");
  });
});

describe("authMessage", () => {
  it.each([
    [{ code: "invalid_credentials" }, "That email and password don't match. Check them and try again."],
    [new Error("Invalid login credentials"), "That email and password don't match. Check them and try again."],
    [{ code: "email_not_confirmed" }, "Confirm your email first: open the link we sent you, then sign in."],
    [{ code: "user_already_exists" }, "This email is already in use."],
    [{ code: "over_email_send_rate_limit" }, "Too many attempts. Wait a minute and try again."],
    [{ code: "current_password_invalid" }, "That's not your current password. Try again, or reset it by email."],
    [{ code: "captcha_failed" }, "We couldn't check that you're human. Reload the page and try again."],
    [{ code: "weak_password" }, "Choose a stronger password (at least 8 characters)."],
  ])("rewrites %o in Orbit Talent's voice", (err, msg) => {
    expect(authMessage(err)).toBe(msg);
  });

  it("shows the end of the wait on the person's own clock", () => {
    const sent = "This email was used for an Orbit Talent account until recently. You can join with it again from 2027-01-07T12:30:00Z.";
    const when = new Date("2027-01-07T12:30:00Z").toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
    const refusal = Object.assign(new Error(sent), { status: 409, code: "unknown" });
    expect(authMessage(refusal)).toBe(sent.replace("2027-01-07T12:30:00Z", when));
    expect(when).toContain("January 2027");
  });

  it("passes unknown messages through and never returns an empty string", () => {
    expect(authMessage(new Error("Server exploded"))).toBe("Server exploded");
    expect(authMessage(null)).toBe("Something went wrong. Please try again.");
  });
});

describe("isEmailRefused", () => {
  it.each([
    ["email_refused", true],
    ["user_already_exists", true],
    ["over_email_send_rate_limit", false],
    ["captcha_failed", false],
    [undefined, false],
  ])("%s: %s", (code, refused) => {
    expect(isEmailRefused(Object.assign(new Error("x"), { code }))).toBe(refused);
  });
});

describe("isUnconfirmed", () => {
  it("only matches the unconfirmed-email code", () => {
    expect(isUnconfirmed({ code: "email_not_confirmed" })).toBe(true);
    expect(isUnconfirmed({ code: "invalid_credentials" })).toBe(false);
    expect(isUnconfirmed(null)).toBe(false);
  });
});
