import { expect, it } from "vitest";
import { isCode, isSocial, siteOf } from "./link-icon";

it.each([
  ["https://www.linkedin.com/in/omar", "LinkedIn"],
  ["linkedin.com/in/omar", "LinkedIn"],
  ["https://eg.linkedin.com/in/omar", "LinkedIn"],
  ["HTTPS://GitHub.com/omar", "GitHub"],
  ["https://x.com/omar", "X"],
  ["https://twitter.com/omar", "X"],
  ["https://omar.medium.com/a-post", "Medium"],
  ["https://www.behance.net/omar", "Behance"],
  ["https://github.com.example.net/omar", ""],
  ["https://notgithub.com/omar", ""],
  ["https://omar.example.com", ""],
  ["http://", ""],
  ["", ""],
])("%s is %s", (link, name) => expect(siteOf(link).name).toBe(name));

// The full list of cases is in backend/tests/test_social_links.py.
it("knows a person's page from a repository, a post or a video", () => {
  for (const page of ["linkedin.com/in/omar", "https://github.com/omar/", "https://omar.medium.com", "https://youtube.com/@omar"])
    expect(isSocial(page), page).toBe(true);
  for (const other of ["https://github.com/omar/ledger", "https://gist.github.com/omar", "https://x.com/omar/status/1", "https://youtube.com/watch?v=a", "https://omar.example.com", ""])
    expect(isSocial(other), other).toBe(false);
  expect(isCode("https://github.com/omar/ledger")).toBe(true);
  expect(isCode("https://github.com/omar")).toBe(false);
});
