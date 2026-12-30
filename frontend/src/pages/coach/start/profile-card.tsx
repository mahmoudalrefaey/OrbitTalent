import { Lock, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/logo";
import { OrbitParts } from "@/components/orbit-parts";
import { onlyCode } from "@/lib/dial-codes";
import { initials } from "@/lib/people";
import { cn } from "@/lib/utils";
import { ageOf } from "../profile/dates";
import * as M from "../profile/model";
import type { Answers } from "./answers";

const MISSING = "text-[#F3EFEA]/65";

/** The profile so far, filling in as someone answers. Each finished part fills one part of the orbit. */
export function ProfileCard({ name, answers: a, stage }: { name: string; answers: Answers; stage: number }) {
  const age = ageOf(a.birth);
  const place = [a.city.trim(), a.country].filter(Boolean).join(", ");
  const phone = onlyCode(a.phone) ? "" : a.phone;
  const you = [age !== null && age >= 18 && age <= 110 && `${age} years old`, M.textOf(M.GENDERS, a.gender).toLowerCase()].filter(Boolean).join(", ");
  const service = a.gender === "male" ? M.textOf(M.MILITARY, a.military).toLowerCase() : "";
  const more = [service && `Military service: ${service}`, M.textOf(M.MARITAL, a.marital)].filter(Boolean).join(", ");
  const letters = <span className="font-display font-semibold">{initials(name)}</span>;
  return (
    <aside
      aria-label="Your profile so far"
      className="bg-[#17153B] text-[#F3EFEA] dark:border-border lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-1/2 lg:flex-col lg:border-r lg:border-transparent lg:p-10"
    >
      <span className="hidden lg:block">
        <Logo variant="full" height={28} onDark />
      </span>

      {/* Phones: one strip */}
      <div className="flex items-center gap-3.5 px-4 py-3 sm:px-6 lg:hidden">
        <OrbitParts filled={stage + 1} className="h-16 w-16 shrink-0 text-caption">
          {letters}
        </OrbitParts>
        <div className="min-w-0">
          <p className="truncate font-display text-title-sm">{name || "Your profile"}</p>
          <p className="truncate text-caption text-[#F3EFEA]/85">{[you, place].filter(Boolean).join(", ") || "Your profile starts here"}</p>
        </div>
      </div>

      {/* Computers: the profile, taking shape */}
      <div className="hidden min-h-0 flex-1 flex-col items-center justify-center text-center [overflow-wrap:anywhere] lg:flex">
        <OrbitParts filled={stage + 1} className="h-[min(38vh,340px)] w-[min(38vh,340px)] shrink-0 text-[clamp(32px,6vh,52px)]">
          {letters}
        </OrbitParts>
        <p className="mt-6 line-clamp-2 font-display text-display-sm">{name || "Your profile"}</p>
        <div className="mt-3 space-y-2 text-body-lg">
          <p className={cn(!you && MISSING)}>{you || "Your age and gender"}</p>
          <p className={cn(!a.nationality && MISSING)}>{a.nationality ? `Nationality: ${a.nationality}` : "Your nationality"}</p>
          <p className={cn("flex items-center justify-center gap-2", !place && MISSING)}>
            <MapPin className="h-4 w-4 shrink-0" aria-hidden />
            {place || "Where you live"}
          </p>
          <p className={cn("flex items-center justify-center gap-2", !phone && MISSING)}>
            <Phone className="h-4 w-4 shrink-0" aria-hidden />
            {phone || "How to reach you"}
          </p>
          {more && <p className="come-in">{more}</p>}
        </div>
      </div>
      <p className="hidden items-center justify-center gap-2 text-label text-[#F3EFEA]/85 lg:flex">
        <Lock className="h-4 w-4" aria-hidden /> Private. Only you can see this.
      </p>
    </aside>
  );
}
