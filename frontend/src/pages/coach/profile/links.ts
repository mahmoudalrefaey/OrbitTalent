/** Links are saved as one list. The editor shows LinkedIn and GitHub in boxes of their own. */
export const MAX_LINKS = 8;

export interface Links {
  linkedin: string;
  github: string;
  other: string[];
}

const on = (site: string) => new RegExp(`^(https?://)?([a-z0-9-]+\\.)*${site}\\.com(/|$)`, "i");
export const isLinkedIn = (url: string) => on("linkedin").test(url.trim());
export const isGitHub = (url: string) => on("github").test(url.trim());

export function split(links: string[]): Links {
  const linkedin = links.find(isLinkedIn) ?? "";
  const github = links.find(isGitHub) ?? "";
  return { linkedin, github, other: links.filter((l) => l !== linkedin && l !== github) };
}
export const join = (l: Links) => [l.linkedin, l.github, ...l.other].map((x) => x.trim()).filter(Boolean);

/** Without the "https://", for reading. */
export const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
