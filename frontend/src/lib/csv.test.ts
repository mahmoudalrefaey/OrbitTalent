import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("returns an empty string for no rows", () => {
    expect(toCsv([])).toBe("");
  });

  it("uses the given column order and blanks missing values", () => {
    const csv = toCsv([{ b: 2, a: 1 }, { a: 3 }], ["a", "b"]);
    expect(csv).toBe("a,b\n1,2\n3,");
  });

  it("quotes commas, quotes and newlines", () => {
    const csv = toCsv([{ skill: 'C, "C++"', note: "line1\nline2" }]);
    expect(csv).toBe('skill,note\n"C, ""C++""","line1\nline2"');
  });
});
