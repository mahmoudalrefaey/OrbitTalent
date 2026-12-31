import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { PRIVACY_VERSION } from "@/lib/privacy";
import Privacy from "./Privacy";

const show = (url: string) => {
  const { container, unmount } = render(<MemoryRouter initialEntries={[url]}><Privacy /></MemoryRouter>);
  const article = container.querySelector("article")!;
  return { article, unmount };
};

/** Companies are described by what they do and where, not named. */
const UNNAMED = /supabase|railway|cloudflare|brevo|gemini/i;

describe("the privacy page", () => {
  it("says the same things in English and Arabic", () => {
    const outline = (url: string) => {
      const { article, unmount } = show(url);
      const sections = [...article.querySelectorAll("section")].map((s) => ({
        id: s.id,
        paragraphs: s.querySelectorAll("p").length,
        points: s.querySelectorAll("li").length,
        rows: s.querySelectorAll("dt").length,
      }));
      unmount();
      return sections;
    };
    const english = outline("/privacy");
    expect(english.length).toBeGreaterThan(8);
    expect(outline("/privacy?lang=ar")).toEqual(english);
  });

  // e2e/privacy.spec.ts checks the opposite: that build has the check switched on.
  it.each(["/privacy", "/privacy?lang=ar"])("%s doesn't mention the human check while it's off", (url) => {
    expect(show(url).article).not.toHaveTextContent(/checks? that you're a person|أنك إنسان/);
  });

  it.each(["/privacy", "/privacy?lang=ar"])("%s says how to reach us, names no supplier, and sends nobody to a regulator", (url) => {
    const { article } = show(url);
    expect(article).toHaveTextContent("hello@orbit-talent.com");
    expect(article).not.toHaveTextContent(UNNAMED);
    expect(article).not.toHaveTextContent(/pdpc|Data Protection Center|complain|شكوى|مركز حماية البيانات/i);
  });

  // Google asks sites that use its sign-in to say so. The rest would mislead people about their CVs.
  it.each([
    ["/privacy", "sign-in with Google", "improve its products, and people who work there may read it", "Ireland", "Netherlands", "United States"],
    ["/privacy?lang=ar", "تسجيل الدخول بحساب Google", "لتحسين منتجاته، وقد يقرؤه أشخاص يعملون لديه", "أيرلندا", "هولندا", "الولايات المتحدة"],
  ])("%s keeps what has to stay", (url, ...facts) => {
    const { article } = show(url);
    for (const fact of facts) expect(article).toHaveTextContent(fact);
  });

  it("carries the date people agree to at sign-up", () => {
    const { article } = show("/privacy");
    expect(within(article).getByText(/Last updated/).querySelector("time")).toHaveAttribute("datetime", PRIVACY_VERSION);
  });

  it("falls back to English for a language it doesn't have", () => {
    show("/privacy?lang=xx");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy at Orbit Talent");
  });
});
