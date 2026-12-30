/** Dates in a profile: "2022-01", "2022", or the person's own words when we couldn't read them. */

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Span {
  start: string;
  end: string;
  now?: boolean;
}

export interface Picked {
  year: string;
  month: string;
  /** Text we couldn't read as a date. */
  words: string;
}

export function parts(saved: string): Picked {
  const m = /^(\d{4})?(?:-(\d\d))?$/.exec(saved);
  return m ? { year: m[1] ?? "", month: m[2] ?? "", words: "" } : { year: "", month: "", words: saved };
}

/** A month without a year is kept as "-05", so the form can ask for the year. */
export const joined = (year: string, month: string) => (month ? `${year}-${month}` : year);
export const needsYear = (saved: string) => /^-\d\d$/.test(saved);

export function inWords(saved: string): string {
  const { year, month, words } = parts(saved);
  return words || [month && MONTHS[Number(month) - 1], year].filter(Boolean).join(" ");
}

export const dayInWords = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : "";
};

/** Whole years since a birth date such as "1997-05-04"; null when it isn't a real day. */
export function ageOf(birth: string, today = new Date()): number | null {
  const [y, m, d] = birth.split("-").map(Number);
  if (!y || !m || !d || new Date(y, m - 1, d).getMonth() !== m - 1) return null;
  const hadBirthday = today >= new Date(today.getFullYear(), m - 1, d);
  return today.getFullYear() - y - (hadBirthday ? 0 : 1);
}

export function spanInWords({ start, end, now }: Span): string {
  return [inWords(start), now ? "now" : inWords(end)].filter(Boolean).join(" to ");
}

/** "2 years 3 months", counting the first and last month. Empty unless both months are known. */
export function lengthOf({ start, end, now }: Span, today = new Date()): string {
  const count = (saved: string) => {
    const { year, month } = parts(saved);
    return year && month ? Number(year) * 12 + Number(month) : null;
  };
  const from = count(start);
  const to = now ? today.getFullYear() * 12 + today.getMonth() + 1 : count(end);
  if (from === null || to === null || to < from) return "";
  const months = to - from + 1;
  const say = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
  return [say(Math.floor(months / 12), "year"), say(months % 12, "month")].filter(Boolean).join(" ");
}

/** True only when both can be read and the end is clearly earlier. */
export function endsBeforeStart({ start, end }: Span): boolean {
  if (parts(start).words || parts(end).words || !start || !end) return false;
  const n = Math.min(start.length, end.length);
  return end.slice(0, n) < start.slice(0, n);
}
