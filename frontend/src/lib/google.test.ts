import { describe, expect, it } from "vitest";
import { inAppBrowser, oneTimeCode } from "./google";

describe("inAppBrowser", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9";
  it.each([
    [`${IPHONE} Mobile/22B83 [LinkedInApp]/9.30.1234`],
    [`${IPHONE} Mobile/22B83`],
    [`${IPHONE} Mobile/22B83 Instagram 350.0.0.0`],
    [`${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 [LinkedInApp]`],
    [`${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0]`],
  ])("knows an app's own browser: %s", (ua) => expect(inAppBrowser(ua)).toBe(true));

  it.each([
    [`${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`],
    [`${IPHONE} CriOS/142.0.0.0 Mobile/15E148 Safari/604.1`],
    [`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36`],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0"],
  ])("leaves real browsers alone: %s", (ua) => expect(inAppBrowser(ua)).toBe(false));
});

describe("oneTimeCode", () => {
  it("is new every time, and comes with its SHA-256 hash", async () => {
    const [a, b] = [await oneTimeCode(), await oneTimeCode()];
    expect(a.code).toMatch(/^[0-9a-f]{64}$/);
    expect(a.code).not.toBe(b.code);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a.code));
    expect(a.hash).toBe(Buffer.from(digest).toString("hex"));
  });
});
