import { cn } from "@/lib/utils";
import { initials } from "@/lib/people";

/** Initials avatar on a warm tint chosen from the name. No photos by default. */
const TINTS = [
  "bg-primary-tint text-primary-tint-foreground",
  "bg-sage-tint text-sage-foreground",
  "bg-accent text-accent-foreground",
  "bg-sunflower-tint text-sunflower-foreground",
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Avatar({
  name,
  size = 40,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold",
        TINTS[hash(name) % TINTS.length],
        className
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials(name)}
    </span>
  );
}
