import type { CvChoices } from "@/api/client";

type Design = CvChoices["design"];

export const DESIGNS: { id: Design; title: string; note: string }[] = [
  { id: "modern", title: "Modern", note: "For any job" },
  { id: "classic", title: "Classic", note: "For any job, quiet and formal" },
  { id: "line", title: "Line", note: "For any job, with a line through time" },
  { id: "tech", title: "Tech", note: "Skills and projects first" },
  { id: "graduate", title: "Graduate", note: "Education and projects first" },
  { id: "executive", title: "Executive", note: "For a long career" },
];

/** The same colours as backend/app/services/cv_maker/designs. All stay readable when printed. */
export const COLOURS: [CvChoices["colour"], string, string][] = [
  ["navy", "Navy", "#22308F"],
  ["black", "Black", "#17171C"],
  ["coral", "Coral", "#B8391B"],
  ["green", "Green", "#17654A"],
  ["plum", "Plum", "#7A2A5E"],
];

export const PARTS: Record<string, string> = {
  summary: "Summary",
  work: "Work",
  education: "Education and courses",
  skills: "Skills",
  projects: "Projects",
  certificates: "Certificates",
  languages: "Languages",
  achievements: "Achievements",
};

export const CONTACT: Record<string, string> = { phone: "Phone", place: "City and country", links: "Links" };

export const PERSONAL: Record<CvChoices["personal"][number], string> = {
  birth: "Birth date",
  nationality: "Nationality",
  gender: "Gender",
  military: "Military service",
  marital: "Marital status",
  licence: "Driving licence",
};

// Made with the real designs and a made-up person.
const PICTURES = import.meta.glob<string>("../../../assets/cv/*.webp", { eager: true, import: "default", query: "?url" });
export const picture = (design: Design, lang: CvChoices["lang"]) => PICTURES[`../../../assets/cv/${design}-${lang}.webp`];
