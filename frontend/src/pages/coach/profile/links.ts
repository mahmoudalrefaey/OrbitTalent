import { isCode, isSocial, siteOf } from "@/components/link-icon";

/** Only social links are kept here, saved as one list. The editor shows LinkedIn and GitHub in boxes of their own. */
export const MAX_LINKS = 8;

export interface Links {
  linkedin: string;
  github: string;
  other: string[];
}

const isLinkedIn = (url: string) => siteOf(url).name === "LinkedIn" && isSocial(url);
const isGitHub = (url: string) => siteOf(url).name === "GitHub" && isSocial(url);

const REPO = "This is a repository. Add it under Projects instead.";
/** What to say about each box that has the wrong kind of link. */
export function linkProblems(l: Links, portfolio: string): Record<string, string> {
  const found: Record<string, string> = {};
  if (l.linkedin.trim() && !isLinkedIn(l.linkedin)) found.linkedin = "Enter the address of your page, such as linkedin.com/in/you.";
  if (l.github.trim() && !isGitHub(l.github)) found.github = isCode(l.github) ? REPO : "Enter the address of your page, such as github.com/you.";
  if (isCode(portfolio)) found.portfolio = REPO;
  const other = otherProblem(l.other);
  if (other) found.other = other;
  else if (join(l).length > MAX_LINKS) found.other = `You can keep up to ${MAX_LINKS} links here. Remove some first.`;
  return found;
}
export function otherProblem(links: string[]): string {
  const wrong = links.find((l) => !isSocial(l));
  if (!wrong) return "";
  return isCode(wrong) ? `${short(wrong)}: ${REPO}` : `${short(wrong)} isn't your page on a social site. A website goes under Portfolio or website.`;
}

export function split(links: string[]): Links {
  const linkedin = links.find(isLinkedIn) ?? "";
  const github = links.find(isGitHub) ?? "";
  return { linkedin, github, other: links.filter((l) => l !== linkedin && l !== github) };
}
export const join = (l: Links) => [l.linkedin, l.github, ...l.other].map((x) => x.trim()).filter(Boolean);

/** Without the "https://", for reading. */
export const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
