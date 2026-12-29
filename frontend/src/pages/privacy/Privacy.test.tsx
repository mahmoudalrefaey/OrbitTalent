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

/** What every version of the page has to name, however it's worded. */
const NAMES = ["Supabase", "Railway", "Cloudflare", "Brevo", "Google", "Gemini", "hello@orbit-talent.com"];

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

  it.each(["/privacy", "/privacy?lang=ar"])("%s names who we are and who receives data, and sends nobody to a regulator", (url) => {
    const { article } = show(url);
    for (const name of NAMES) expect(article).toHaveTextContent(name);
    expect(article).not.toHaveTextContent(/pdpc|Data Protection Center|complain|شكوى|مركز حماية البيانات/i);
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
