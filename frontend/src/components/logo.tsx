import fullColor from "@/assets/orbittalent-horizontal-color.svg";
import fullOnDark from "@/assets/orbittalent-horizontal-on-dark.svg";
import symbolColor from "@/assets/orbittalent-symbol-color.svg";
import symbolOnDark from "@/assets/orbittalent-symbol-on-dark.svg";
import { cn } from "@/lib/utils";

interface LogoProps {
  variant?: "full" | "symbol";
  className?: string;
  /** Pixel height; width scales with the artwork's aspect ratio. */
  height?: number;
  /** Force the on-dark artwork regardless of theme (e.g. on an ink panel). */
  onDark?: boolean;
}

/**
 * Orbit Talent logo, using the official artwork unchanged (copied into src/assets).
 * Picks the colour or on-dark version from the active theme.
 * Minimum sizes (BRAND_IDENTITY §3): full 96px wide, symbol 20px.
 */
export function Logo({ variant = "full", className, height = 28, onDark = false }: LogoProps) {
  const light = variant === "full" ? fullColor : symbolColor;
  const dark = variant === "full" ? fullOnDark : symbolOnDark;
  const img = "w-auto select-none";

  if (onDark) {
    return (
      <img
        src={dark}
        alt="Orbit Talent"
        style={{ height }}
        className={cn(img, className)}
        draggable={false}
      />
    );
  }

  return (
    <span className={cn("inline-flex shrink-0", className)}>
      <img
        src={light}
        alt="Orbit Talent"
        style={{ height }}
        className={cn(img, "dark:hidden")}
        draggable={false}
      />
      <img
        src={dark}
        alt="Orbit Talent"
        style={{ height }}
        className={cn(img, "hidden dark:block")}
        draggable={false}
      />
    </span>
  );
}
