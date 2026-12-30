import { useId } from "react";
import { Select } from "@/components/ui/select";
import { MONTHS, joined, parts } from "./dates";

const NOW = new Date().getFullYear();
/** Newest first; a saved year outside the list is added to it. */
export const yearsFrom = (newest: number, count: number, saved = "") => {
  const list = Array.from({ length: count }, (_, i) => String(newest - i));
  return saved && !list.includes(saved) ? [...list, saved].sort().reverse() : list;
};

/** A month and a year from two lists. The month can be left out. */
export function MonthPick({
  label,
  value,
  onChange,
  error,
  ahead = 0,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Years after this one to offer, for a degree that isn't finished. */
  ahead?: number;
}) {
  const id = useId();
  const { year, month, words } = parts(value);
  const help = error || (words && `You wrote “${words}”. Choose a month and year to replace it.`);
  const field = { "aria-invalid": !!error, "aria-describedby": help ? id : undefined, className: "w-full" };
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="mb-1.5 text-label text-foreground">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <Select aria-label={`${label}, month`} value={month} onChange={(e) => onChange(joined(year, e.target.value))} {...field}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, "0")}>
              {m}
            </option>
          ))}
        </Select>
        <Select aria-label={`${label}, year`} value={year} onChange={(e) => onChange(joined(e.target.value, month))} {...field}>
          <option value="">Year</option>
          {yearsFrom(NOW + ahead, 65 + ahead, year).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </Select>
      </div>
      {help && (
        <p id={id} role={error ? "alert" : undefined} className={error ? "text-xs text-danger" : "text-xs text-muted-foreground"}>
          {help}
        </p>
      )}
    </fieldset>
  );
}
