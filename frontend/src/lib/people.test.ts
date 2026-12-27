import { describe, expect, it } from "vitest";
import { candidateLocation, candidateName, firstName, initials, nameFromFilename } from "./people";

describe("nameFromFilename", () => {
  it.each([
    ["amira_haddad_cv.pdf", "Amira Haddad"],
    ["priya_nair_CV_final.docx", "Priya Nair"],
    ["jonas-berg-resume.txt", "Jonas Berg"],
    ["LucasMoreau.pdf", "Lucas Moreau"],
    ["Resume - Sara Ali (1).pdf", "Sara Ali"],
    ["john.smith.v2.2024.pdf", "John Smith"],
  ])("%s → %s", (file, name) => {
    expect(nameFromFilename(file)).toBe(name);
  });

  it.each(["cv.pdf", "resume_final_v3.docx", "12345.pdf", "one two three four five.pdf"])(
    "gives up on %s",
    (file) => {
      expect(nameFromFilename(file)).toBeNull();
    }
  );
});

describe("candidateName", () => {
  it("falls back to a neutral label when the filename has no name", () => {
    expect(candidateName({ filename: "cv.pdf" })).toBe("Unnamed candidate");
  });
});

describe("initials", () => {
  it.each([
    ["Amira Haddad", "AH"],
    ["Priya", "P"],
    ["Ana Maria Lopez", "AL"],
    ["", "?"],
  ])("%s → %s", (name, out) => {
    expect(initials(name)).toBe(out);
  });
});

describe("candidateLocation", () => {
  it("joins city and country and drops what's missing", () => {
    expect(candidateLocation({ city: "Cairo", country: "Egypt" })).toBe("Cairo, Egypt");
    expect(candidateLocation({ city: null, country: "Egypt" })).toBe("Egypt");
    expect(candidateLocation({ city: null, country: null })).toBeNull();
  });
});

describe("firstName", () => {
  it("uses the first word, and a kind phrase for unnamed people", () => {
    expect(firstName("Amira Haddad")).toBe("Amira");
    expect(firstName("Unnamed candidate")).toBe("this candidate");
  });
});
