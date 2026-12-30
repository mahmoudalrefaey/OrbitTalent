import type { AboutYou, CandidateProfile } from "@/api/client";
import { onlyCode } from "@/lib/dial-codes";
import { tidy } from "@/lib/details";
import { ageOf } from "../profile/dates";
import type { Sections } from "../profile/model";

export type Answers = Required<Pick<Sections["personal"], "birth" | "gender" | "nationality" | "military" | "marital">> &
  Pick<Sections["about"], "country" | "city" | "phone">;
export type Key = keyof Answers;

/** Step 2 of joining, in three parts. Military service and marital status can stay empty. */
export const STAGES: { title: (first: string) => string; about: string; keys: Key[] }[] = [
  {
    title: (first) => (first ? `Nice to meet you, ${first}` : "Nice to meet you"),
    about: "Three quick facts to start your profile.",
    keys: ["birth", "gender", "nationality"],
  },
  {
    title: () => "Where can employers reach you?",
    about: "Where you live now, and the number you answer.",
    keys: ["country", "city", "phone"],
  },
  {
    title: () => "Two things employers often ask",
    about: "Answer them now or leave them empty. You can finish either way.",
    keys: ["military", "marital"],
  },
];

export const answersOf = ({ personal: p, about: a }: CandidateProfile): Answers => ({
  birth: p.birth,
  gender: p.gender,
  nationality: p.nationality,
  country: a.country,
  city: a.city,
  phone: a.phone || "",
  military: p.military,
  marital: p.marital,
});

/** What's wrong with an answer, or nothing. The server checks the same things. */
export function problem(key: Key, answers: Answers): string {
  const value = answers[key].trim();
  switch (key) {
    case "birth": {
      if (!value) return "Choose your birth date.";
      const age = ageOf(value);
      return age === null ? "Choose a real day, month and year." : age > 110 ? "Check the year." : "";
    }
    case "gender":
      return value ? "" : "Choose one.";
    case "nationality":
      return value ? "" : "Choose your nationality.";
    case "country":
      return value ? "" : "Choose the country you live in now.";
    case "city":
      return value ? "" : "Type your city.";
    case "phone": {
      const digits = value.replace(/\D/g, "").length;
      const fine = !onlyCode(value) && /^\+?[\d\s().\-/]+$/.test(value) && digits >= 7 && digits <= 15;
      return fine ? "" : "Type your phone number with its country code.";
    }
    default:
      return "";
  }
}

export function problemsIn(stage: number, answers: Answers): Partial<Record<Key, string>> {
  return Object.fromEntries(STAGES[stage].keys.map((k) => [k, problem(k, answers)]).filter(([, text]) => text));
}

/** The first part with something missing, so people who come back go on where they stopped. */
export function firstOpen(answers: Answers): number {
  const open = [0, 1].find((stage) => Object.keys(problemsIn(stage, answers)).length);
  return open ?? 2;
}

/** What one part sends. Women aren't asked about military service here, so nothing about it is sent. */
export function toSend(stage: number, answers: Answers): Partial<AboutYou> {
  const keys = STAGES[stage].keys.filter((k) => k !== "military" || answers.gender === "male");
  return Object.fromEntries(keys.map((k) => [k, tidy(answers[k])]));
}

/** An Arabic keyboard may type ٠١٢ or ۰۱۲. */
export const plainDigits = (text: string) =>
  text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
