import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge needs to know our custom type scale (tailwind.config.js
 * fontSize), otherwise it mistakes `text-label` for a colour and drops it when
 * merged with `text-foreground`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "caption", "label", "body", "body-lg",
            "title-sm", "title-md", "title-lg", "display-sm", "display-lg",
          ],
        },
      ],
    },
  },
});

/** Merge conditional class names, de-duplicating conflicting Tailwind utilities. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a USD amount compactly (e.g. $0.0042, $1.23, $1.2k). */
export function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  if (n < 1000) return `$${n.toFixed(2)}`;
  return `$${(n / 1000).toFixed(1)}k`;
}

/** A plain-language message for an error from the API or the network. */
export function errorText(e: unknown): string {
  if (e instanceof TypeError) return "We couldn't reach Orbit Talent. Check your connection and try again.";
  if (e instanceof Error && e.message) return e.message;
  return "Something went wrong. Please try again.";
}
