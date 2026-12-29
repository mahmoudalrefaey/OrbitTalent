import type { ReactNode } from "react";

/** One language's version of the privacy notice. Privacy.test.tsx keeps the versions in step. */
export interface Notice {
  lang: "en" | "ar";
  dir: "ltr" | "rtl";
  title: string;
  description: string;
  updated: string;
  contents: string;
  intro: ReactNode;
  sections: { id: string; title: string; body: Block[] }[];
}

export type Block = { p: ReactNode } | { points: ReactNode[] } | { rows: [term: string, text: ReactNode][] };

/** A link whose text stays left to right, also inside Arabic. */
function Out({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} dir="ltr" className="font-medium text-link underline underline-offset-4 [overflow-wrap:anywhere]">
      {children}
    </a>
  );
}

export const MAIL = <Out href="mailto:hello@orbit-talent.com">hello@orbit-talent.com</Out>;
export const REGULATOR = <Out href="https://pdpc.gov.eg">pdpc.gov.eg</Out>;
export const geminiTerms = (text: string) => (
  <a
    href="https://ai.google.dev/gemini-api/terms"
    className="font-medium text-link underline underline-offset-4"
  >
    {text}
  </a>
);
