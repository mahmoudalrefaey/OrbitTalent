import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Logo } from "@/components/logo";

/**
 * Brand panel for sign-in / sign-up (lg+). Ink navy with paper text
 * (16.4:1) instead of white-on-gradient, which failed contrast on coral.
 */
export function AuthBrandPanel({
  headline,
  subline,
  points,
}: {
  headline: string;
  subline: string;
  points: string[];
}) {
  return (
    <div className="relative hidden overflow-hidden bg-[#17153B] text-[#F3EFEA] dark:border-r dark:border-border lg:flex lg:w-1/2">
      {/* The logo's open orbit, drawn large and quiet. */}
      <svg
        viewBox="0 0 100 100"
        className="pointer-events-none absolute -bottom-40 -right-40 h-[36rem] w-[36rem] opacity-[0.08]"
        aria-hidden
      >
        <path
          d="M36.16 6.13A46 46 0 0 1 92.5 32.4L85.92 34.8A39 39 0 0 0 38.56 12.72ZM93.87 36.16A46 46 0 0 1 67.6 92.5L63.15 80.27A33 33 0 0 0 81.64 40.61ZM63.84 93.87A46 46 0 0 1 7.5 67.6L25.38 61.09A27 27 0 0 0 57.33 75.99ZM6.13 63.84A46 46 0 0 1 32.4 7.5L41.31 31.98A20 20 0 0 0 30.62 54.93Z"
          fill="#F3EFEA"
        />
      </svg>

      <div className="relative z-10 flex w-full flex-col justify-between p-12">
        <Link to="/" className="w-fit" aria-label="OrbitTalent home">
          <Logo variant="full" height={28} onDark />
        </Link>

        <div className="max-w-md">
          <h2 className="text-display-sm text-[#F3EFEA]">{headline}</h2>
          <p className="mt-3 text-body-lg text-[#F3EFEA]/80">{subline}</p>
          <ul className="mt-8 space-y-4">
            {points.map((v) => (
              <li key={v} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FF6B4A] text-[#17153B]">
                  <Check className="h-4 w-4" aria-hidden />
                </span>
                <span className="text-body text-[#F3EFEA]/90">{v}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-caption text-[#F3EFEA]/70">People first. The technology works quietly in the background.</p>
      </div>
    </div>
  );
}
