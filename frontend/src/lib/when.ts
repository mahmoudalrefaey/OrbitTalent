/** "7 January 2027 at 14:30", on the person's own clock. */
export function dayAndTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
}

/** "today", "2 days ago", "last week": how long ago something was, by the person's own calendar. */
export function daysAgo(iso: string, now = new Date()): string {
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.max(0, Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000));
  const say = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (days < 7) return say.format(-days, "day");
  if (days < 30) return say.format(-Math.floor(days / 7), "week");
  if (days < 365) return say.format(-Math.floor(days / 30), "month");
  return say.format(-Math.floor(days / 365), "year");
}
