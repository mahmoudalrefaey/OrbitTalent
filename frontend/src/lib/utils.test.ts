import { describe, expect, it } from "vitest";
import { cn, errorText, formatUsd } from "./utils";

describe("cn", () => {
  it("keeps custom font sizes alongside text colours", () => {
    // Regression: tailwind-merge used to treat text-label as a colour and drop it.
    expect(cn("text-label font-semibold", "text-primary-foreground")).toBe(
      "text-label font-semibold text-primary-foreground"
    );
  });

  it("lets a later size or colour win", () => {
    expect(cn("text-body", "text-title-sm")).toBe("text-title-sm");
    expect(cn("text-foreground", "text-muted-foreground")).toBe("text-muted-foreground");
  });
});

describe("formatUsd", () => {
  it.each([
    [0, "$0.00"],
    [0.0042, "$0.0042"],
    [1.234, "$1.23"],
    [1234, "$1.2k"],
  ])("%d → %s", (n, out) => {
    expect(formatUsd(n)).toBe(out);
  });
});

describe("errorText", () => {
  it("explains network failures in plain words", () => {
    expect(errorText(new TypeError("Failed to fetch"))).toMatch(/couldn't reach Orbit Talent/);
  });
  it("passes API messages through and has a fallback", () => {
    expect(errorText(new Error("Role not found"))).toBe("Role not found");
    expect(errorText(null)).toBe("Something went wrong. Please try again.");
  });
});
