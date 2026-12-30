import type { CandidateProfile } from "@/api/client";
import type { Options } from "@/components/ui/choice";

export type Sections = Omit<CandidateProfile, "fill" | "photo" | "sharing">;
export type Work = Sections["work"][number];
export type Education = Sections["education"][number];
export type Project = Sections["projects"][number];
export type Achievement = Sections["achievements"][number];
export type Certificate = Sections["skills"]["certificates"][number];

// ----------------------------------------------------------------------------- choices

export const JOB_TYPES = [
  ["full_time", "Full time"],
  ["part_time", "Part time"],
  ["freelance", "Freelance"],
  ["internship", "Internship"],
  ["shifts", "Shifts"],
  ["volunteering", "Volunteering"],
] as const satisfies Options<Sections["wishes"]["types"][number]>;
export const WAYS = [
  ["remote", "Remote"],
  ["hybrid", "Hybrid"],
  ["onsite", "On-site"],
] as const satisfies Options<Sections["wishes"]["ways"][number]>;
export const SEARCH = [
  ["looking", "Looking now"],
  ["open", "Open to offers"],
  ["not_looking", "Not looking"],
] as const satisfies Options<Sections["wishes"]["search"]>;
export const YES_NO = [
  ["yes", "Yes"],
  ["no", "No"],
] as const;
export const LEVELS = [
  ["student", "Student"],
  ["entry", "Entry level"],
  ["experienced", "Experienced"],
  ["manager", "Manager"],
  ["senior", "Senior management"],
] as const satisfies Options<Sections["about"]["level"]>;
export const DEGREES = [
  ["high_school", "High school"],
  ["diploma", "Diploma"],
  ["bachelor", "Bachelor's degree"],
  ["master", "Master's degree"],
  ["doctorate", "Doctorate"],
] as const satisfies Options<Education["level"]>;
export const AWARDS = [
  ["award", "Award"],
  ["publication", "Publication"],
  ["volunteering", "Volunteering"],
  ["other", "Other"],
] as const satisfies Options<Achievement["kind"]>;
export const GENDERS = [
  ["female", "Female"],
  ["male", "Male"],
] as const satisfies Options<Sections["personal"]["gender"]>;
export const MILITARY = [
  ["completed", "Completed"],
  ["exempted", "Exempted"],
  ["postponed", "Postponed"],
  ["serving", "Serving now"],
  ["not_applicable", "Doesn't apply"],
] as const satisfies Options<Sections["personal"]["military"]>;
export const MILITARY_NOTES = {
  completed: "You finished your service",
  exempted: "You don't have to serve",
  postponed: "Delayed, for example while you study",
  serving: "You're in service today",
  not_applicable: "Your country doesn't ask for it",
};
export const MARITAL = [
  ["single", "Single"],
  ["married", "Married"],
  ["divorced", "Divorced"],
  ["widowed", "Widowed"],
] as const satisfies Options<Sections["personal"]["marital"]>;
/** The choices in a form. "Prefer not to say" isn't in MARITAL, so no page ever shows it. */
export const MARITAL_ANSWERS = [...MARITAL, ["prefer_not", "Prefer not to say"]] as const satisfies Options<
  Sections["personal"]["marital"]
>;
export const STARTS = ["Right away", "In two weeks", "In one month", "In two months", "Later"];
export const CURRENCIES = ["EGP", "SAR", "AED", "KWD", "QAR", "BHD", "OMR", "JOD", "USD", "EUR", "GBP"];

export const textOf = (options: Options<string>, key: string) => options.find(([k]) => k === key)?.[1] ?? "";
export const yearsText = (n: number | null) =>
  n === null ? "" : n === 0 ? "Under 1 year" : n >= 30 ? "30 years or more" : `${n} year${n === 1 ? "" : "s"}`;

// The names the API reads from a CV (backend/app/services/profile.py).
export const COUNTRIES =
  "Afghanistan|Albania|Algeria|Andorra|Angola|Argentina|Armenia|Australia|Austria|Azerbaijan|Bahamas|Bahrain|Bangladesh|Barbados|Belarus|Belgium|Belize|Benin|Bhutan|Bolivia|Bosnia and Herzegovina|Botswana|Brazil|Brunei|Bulgaria|Burkina Faso|Burundi|Cambodia|Cameroon|Canada|Cape Verde|Chad|Chile|China|Colombia|Comoros|Congo|Costa Rica|Croatia|Cuba|Cyprus|Czechia|Denmark|Djibouti|Dominica|Dominican Republic|Ecuador|Egypt|El Salvador|Eritrea|Estonia|Eswatini|Ethiopia|Fiji|Finland|France|Gabon|Gambia|Georgia|Germany|Ghana|Greece|Grenada|Guatemala|Guinea|Guyana|Haiti|Honduras|Hong Kong|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|Kazakhstan|Kenya|Kosovo|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Lesotho|Liberia|Libya|Liechtenstein|Lithuania|Luxembourg|Madagascar|Malawi|Malaysia|Maldives|Mali|Malta|Mauritania|Mauritius|Mexico|Moldova|Monaco|Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nepal|Netherlands|New Zealand|Nicaragua|Niger|Nigeria|North Korea|North Macedonia|Norway|Oman|Pakistan|Palestine|Panama|Papua New Guinea|Paraguay|Peru|Philippines|Poland|Portugal|Qatar|Romania|Russia|Rwanda|Saudi Arabia|Senegal|Serbia|Seychelles|Sierra Leone|Singapore|Slovakia|Slovenia|Somalia|South Africa|South Korea|South Sudan|Spain|Sri Lanka|Sudan|Suriname|Sweden|Switzerland|Syria|Taiwan|Tajikistan|Tanzania|Thailand|Togo|Trinidad and Tobago|Tunisia|Turkey|Turkmenistan|Uganda|Ukraine|United Arab Emirates|United Kingdom|United States|Uruguay|Uzbekistan|Venezuela|Vietnam|Yemen|Zambia|Zimbabwe".split(
    "|"
  );

// ----------------------------------------------------------------------------- lists

export type ListKey = "work" | "degrees" | "courses" | "certificates" | "projects" | "achievements";
export type Entry = Work | Education | Project | Achievement | Certificate;

/** Where a list lives in the profile: degrees and courses share one, certificates sit with skills. */
export function entriesOf(p: Sections, list: ListKey): Entry[] {
  if (list === "degrees") return p.education.filter((e) => e.kind === "degree");
  if (list === "courses") return p.education.filter((e) => e.kind === "course");
  if (list === "certificates") return p.skills.certificates;
  return p[list];
}
export function withEntries(p: Sections, list: ListKey, next: Entry[]): Partial<Sections> {
  if (list === "degrees" || list === "courses") {
    const others = p.education.filter((e) => (e.kind === "course") !== (list === "courses"));
    return { education: [...others, ...(next as Education[])] };
  }
  if (list === "certificates") return { skills: { ...p.skills, certificates: next as Certificate[] } };
  return { [list]: next };
}

// ----------------------------------------------------------------------------- sections

export const SECTIONS = [
  { id: "about", title: "About you" },
  { id: "experience", title: "Experience" },
  { id: "education", title: "Education" },
  { id: "skills", title: "Skills and languages" },
  { id: "projects", title: "Projects and achievements" },
  { id: "looking-for", title: "What I'm looking for" },
  { id: "contact", title: "Contact and place" },
  { id: "links", title: "Social links" },
  { id: "personal", title: "Personal details" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];
export const EDIT = "/me/profile/edit";

export const linksOf = (p: Sections) => [p.about.portfolio, ...p.about.links].filter(Boolean);

/** One line about what a section holds; empty when there's nothing yet. */
export function gist(id: SectionId, p: Sections): string {
  const n = (count: number, one: string) => (count ? `${count} ${one}${count === 1 ? "" : "s"}` : "");
  const line = (...parts: string[]) => parts.filter(Boolean).join(", ");
  const { about, wishes, skills } = p;
  switch (id) {
    case "about":
      return about.headline || (about.summary && "Summary");
    case "experience":
      return line(n(p.work.length, "job")) || textOf(LEVELS, about.level) || yearsText(about.years);
    case "education":
      return line(n(entriesOf(p, "degrees").length, "degree"), n(entriesOf(p, "courses").length, "course"));
    case "skills":
      return line(n(skills.skills.length, "skill"), n(skills.languages.length, "language"), n(skills.certificates.length, "certificate"));
    case "projects":
      return line(n(p.projects.length, "project"), n(p.achievements.length, "achievement"));
    case "looking-for":
      return line(textOf(SEARCH, wishes.search), ...wishes.types.map((t) => textOf(JOB_TYPES, t)), ...wishes.roles) || (wishesRows(p)[0]?.[1] ?? "");
    case "contact":
      return line(about.city, about.country) || about.phone;
    case "links":
      return n(linksOf(p).length, "link");
    case "personal":
      return n(Object.values(p.personal).filter((v) => v && v !== "prefer_not").length, "detail");
  }
}

type Rows = [string, string][];
const filled = (rows: Rows) => rows.filter(([, value]) => value);

export function wishesRows({ wishes: w }: Sections): Rows {
  return filled([
    ["Search", textOf(SEARCH, w.search)],
    ["Job titles", w.roles.join(", ")],
    ["Job types", w.types.map((t) => textOf(JOB_TYPES, t)).join(", ")],
    ["Where", [...w.ways.map((x) => textOf(WAYS, x)), ...w.places].join(", ")],
    ["Open to moving", textOf(YES_NO, w.relocate)],
    ["Lowest salary", w.salary ? `${w.currency} ${w.salary.toLocaleString("en")} a month, net`.trim() : ""],
    ["Can start", w.start],
    ["Visa", w.visa],
  ]);
}

/** Nothing from a CV yet: contact and personal details come from joining. */
export const needsCv = (p: Sections) =>
  !p.work.length && !p.education.length && !p.projects.length && !Object.values(p.skills).some((x) => x.length);
export const isNew = (p: Sections) => SECTIONS.every(({ id }) => !gist(id, p));
