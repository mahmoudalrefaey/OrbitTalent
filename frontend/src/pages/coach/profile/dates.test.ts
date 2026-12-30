import { describe, expect, it } from "vitest";
import { dayInWords, endsBeforeStart, inWords, joined, lengthOf, needsYear, parts, spanInWords } from "./dates";

describe("profile dates", () => {
  it("reads and writes months, years and words", () => {
    expect(parts("2022-01")).toEqual({ year: "2022", month: "01", words: "" });
    expect(parts("Summer 2021").words).toBe("Summer 2021");
    expect(["2022-01", "2022", "Summer 2021", ""].map(inWords)).toEqual(["Jan 2022", "2022", "Summer 2021", ""]);
    expect(joined("", "05")).toBe("-05");
    expect(needsYear("-05") && !needsYear("2022-05") && !needsYear("")).toBe(true);
    expect(dayInWords("1997-05-04")).toBe("4 May 1997");
    expect(dayInWords("1997--04")).toBe("");
  });

  it("says how long a job lasted, counting both months", () => {
    const today = new Date(2026, 11, 30);
    expect(lengthOf({ start: "2020-01", end: "2020-06" })).toBe("6 months");
    expect(lengthOf({ start: "2020-09", end: "2022-11" })).toBe("2 years 3 months");
    expect(lengthOf({ start: "2020-01", end: "2020-12" })).toBe("1 year");
    expect(lengthOf({ start: "2026-12", end: "", now: true }, today)).toBe("1 month");
    expect(lengthOf({ start: "2020", end: "2021" })).toBe("");
    expect(lengthOf({ start: "2022-05", end: "2021-01" })).toBe("");
  });

  it("writes a span and notices an end before the start", () => {
    expect(spanInWords({ start: "2022-01", end: "", now: true })).toBe("Jan 2022 to now");
    expect(spanInWords({ start: "", end: "2019" })).toBe("2019");
    expect(endsBeforeStart({ start: "2022-05", end: "2022-01" })).toBe(true);
    expect(endsBeforeStart({ start: "2022-05", end: "2022" })).toBe(false);
    expect(endsBeforeStart({ start: "2022", end: "later" })).toBe(false);
  });
});
