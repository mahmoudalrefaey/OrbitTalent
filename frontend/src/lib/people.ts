import type { Candidate } from "@/api/client";

/**
 * People-first helpers. The API doesn't return a candidate name yet
 * (IMPLEMENTATION_ROADMAP, backend item B1), so until it does we derive a
 * readable name from the CV filename and always show the filename as a caption.
 */

const NOISE = new Set([
  "cv", "resume", "résumé", "curriculum", "vitae", "final", "updated", "new",
  "latest", "copy", "draft", "english", "en", "eng", "ar", "fr", "de",
  "profile", "the", "of", "my", "doc", "pdf", "docx", "txt",
]);

export function nameFromFilename(filename: string): string | null {
  const base = filename.replace(/\.[a-z0-9]{2,5}$/i, "");
  const words = base
    .replace(/([a-z])([A-Z])/g, "$1 $2") // camelCase → words
    .split(/[\s_.\-()[\]+,]+/)
    .filter(Boolean)
    .filter((w) => !NOISE.has(w.toLowerCase()))
    .filter((w) => !/\d/.test(w)) // drop v2, 2024, (1) …
    .filter((w) => w.length > 1);
  if (words.length === 0 || words.length > 4) return null;
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}

/** The name to show for a candidate. */
export function candidateName(c: Pick<Candidate, "filename">): string {
  return nameFromFilename(c.filename) ?? "Unnamed candidate";
}

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** "Cairo, Egypt" / "Egypt" / null */
export function candidateLocation(c: Pick<Candidate, "city" | "country">): string | null {
  return [c.city, c.country].filter(Boolean).join(", ") || null;
}

/** First name for friendly copy ("Moved Amira to Interviewing"). */
export function firstName(name: string): string {
  return name === "Unnamed candidate" ? "this candidate" : name.split(" ")[0];
}
