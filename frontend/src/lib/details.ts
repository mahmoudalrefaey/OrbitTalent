/** Longest name, role or company the API keeps (app/core/security.py). */
export const DETAIL_MAX = 120;

/** One line with single spaces, as the API saves it. */
export const tidy = (text: string) => text.trim().replace(/\s+/g, " ");
