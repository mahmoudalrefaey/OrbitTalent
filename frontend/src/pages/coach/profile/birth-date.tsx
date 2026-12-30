import { useId } from "react";
import { Select } from "@/components/ui/select";
import { MONTHS } from "./dates";
import { yearsFrom } from "./month-pick";

export function BirthDate({ value, error, onChange }: { value: string; error?: string; onChange: (v: string) => void }) {
  const id = useId();
  const [y = "", m = "", d = ""] = value.split("-");
  const put = (year: string, month: string, day: string) => onChange(year || month || day ? `${year}-${month}-${day}` : "");
  const two = (n: number) => String(n).padStart(2, "0");
  const field = { "aria-invalid": !!error, "aria-describedby": error ? id : undefined, className: "w-full" };
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-label text-foreground">Birth date</legend>
      <div className="grid max-w-sm grid-cols-[1fr_1.1fr_1.2fr] gap-2">
        <Select aria-label="Day" value={d} onChange={(e) => put(y, m, e.target.value)} {...field}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={two(i + 1)}>
              {i + 1}
            </option>
          ))}
        </Select>
        <Select aria-label="Month" value={m} onChange={(e) => put(y, e.target.value, d)} {...field}>
          <option value="">Month</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={two(i + 1)}>
              {name}
            </option>
          ))}
        </Select>
        <Select aria-label="Year" value={y} onChange={(e) => put(e.target.value, m, d)} {...field}>
          <option value="">Year</option>
          {yearsFrom(new Date().getFullYear() - 16, 85, y).map((year) => (
            <option key={year}>{year}</option>
          ))}
        </Select>
      </div>
      {error && (
        <p id={id} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
