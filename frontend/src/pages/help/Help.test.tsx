import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ar } from "./ar";
import { en } from "./en";
import Contact from "./Contact";
import Help from "./Help";

vi.mock("@/context/auth", () => ({ useAuth: () => ({ user: null, loading: false }) }));

const show = (url: string) => render(<MemoryRouter initialEntries={[url]}>{url.startsWith("/contact") ? <Contact /> : <Help />}</MemoryRouter>).container;
const outline = (url: string) =>
  [...show(url).querySelectorAll("details")].map((d) => ({
    id: d.id,
    paragraphs: d.querySelectorAll("p").length,
    links: [...d.querySelectorAll("a")].map((a) => a.getAttribute("href")!.replace("?lang=ar", "")),
    numbers: (d.textContent!.match(/\d+/g) ?? []).sort(),
  }));

describe("the Help page", () => {
  it("answers the same questions in English and Arabic, with the same links and numbers", () => {
    const english = outline("/help");
    expect(english.length).toBeGreaterThan(12);
    expect(outline("/help?lang=ar")).toEqual(english);
  });

  it("has all of Write to us in both languages", () => {
    expect(ar.contact.before.items).toHaveLength(en.contact.before.items.length);
    expect(ar.contact.after.items).toHaveLength(en.contact.after.items.length);
    expect(Object.keys(ar.contact.form)).toEqual(Object.keys(en.contact.form));
    for (const [key, text] of Object.entries(ar.contact.form)) expect(text, key).toMatch(/[\u0600-\u06FF]/);
  });

  it.each(["/help", "/help?lang=ar", "/contact", "/contact?lang=ar"])("%s doesn't show our email address or name a supplier", (url) => {
    const html = show(url).innerHTML;
    expect(html).not.toMatch(/orbit-talent\.com|mailto:|supabase|railway|cloudflare|brevo|gemini/i);
  });
});
