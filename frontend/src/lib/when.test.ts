import { expect, it } from "vitest";
import { daysAgo } from "./when";

const now = new Date(2026, 11, 30, 9, 0);
const at = (...d: [number, number, number, number]) => new Date(...d).toISOString();

it.each([
  [at(2026, 11, 30, 8), "today"],
  [at(2026, 11, 30, 12), "today"], // a clock that's a little ahead
  [at(2026, 11, 29, 23), "yesterday"],
  [at(2026, 11, 28, 9), "2 days ago"],
  [at(2026, 11, 16, 9), "2 weeks ago"],
  [at(2026, 9, 1, 9), "3 months ago"],
  [at(2024, 9, 1, 9), "2 years ago"],
])("%s was %s", (iso, text) => expect(daysAgo(iso, now)).toBe(text));
