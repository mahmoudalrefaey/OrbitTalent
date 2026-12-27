import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pollEvery, resetPolling } from "./poll";

describe("pollEvery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00Z"));
  });
  afterEach(() => {
    resetPolling("k");
    vi.useRealTimers();
  });

  it("doesn't poll when nothing is in progress", () => {
    expect(pollEvery("k", false)).toBe(false);
  });

  it("slows down over time and stops after the cap", () => {
    expect(pollEvery("k", true)).toBe(2000);
    vi.advanceTimersByTime(61_000);
    expect(pollEvery("k", true)).toBe(5000);
    vi.advanceTimersByTime(3 * 60_000);
    expect(pollEvery("k", true)).toBe(15_000);
    vi.advanceTimersByTime(10 * 60_000);
    expect(pollEvery("k", true)).toBe(false); // a stuck job can't poll forever
  });

  it("restarts the clock once the work finishes or is reset", () => {
    pollEvery("k", true);
    vi.advanceTimersByTime(5 * 60_000);
    expect(pollEvery("k", true)).toBe(15_000);
    pollEvery("k", false);
    expect(pollEvery("k", true)).toBe(2000);
    vi.advanceTimersByTime(5 * 60_000);
    resetPolling("k");
    expect(pollEvery("k", true)).toBe(2000);
  });
});
