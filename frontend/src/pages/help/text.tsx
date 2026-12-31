import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "@/context/auth";

/** One language's version of Help and Write to us. Help.test.tsx keeps the versions in step. */
export interface HelpText {
  lang: "en" | "ar";
  dir: "ltr" | "rtl";
  title: string;
  description: string;
  intro: string;
  groups: { id: string; title: string; items: Question[] }[];
  /** Above the link to Write to us. */
  notFound: string;
  contact: ContactText;
}
export interface ContactText {
  title: string;
  description: string;
  intro: string;
  toHelp: string;
  before: { title: string; items: string[] };
  after: { title: string; items: string[] };
  form: FormText;
}
export interface Question {
  id: string;
  q: string;
  /** Paragraphs. */
  a: ReactNode[];
}
export interface FormText {
  email: string;
  subject: string;
  message: string;
  send: string;
  noEmail: string;
  badEmail: string;
  noSubject: string;
  noMessage: string;
  notSent: string;
  tryAgain: string;
  tooMany: string;
  sent: string;
  /** Before the address the answer goes to. */
  answerTo: string;
  /** After it: how soon. */
  soon: string;
  another: string;
}

/** What the free plan allows. tests/test_help_facts.py on the server fails if these differ. */
export const LIMITS = { checks: 5, tailorings: 3, improvements: 10, cvs: 10, sizeMB: 5, pages: 10, uploads: 500, atOnce: 10 };

export const quiet = "flex min-h-11 items-center font-medium text-link underline-offset-4 hover:underline";

const link = "font-medium text-link underline underline-offset-4";
export const To = ({ to, children }: { to: string; children: string }) => <Link to={to} className={link}>{children}</Link>;

/** A settings section, on the side of the person who's signed in. */
export function ToSetting({ id, children }: { id: string; children: string }) {
  const { user } = useAuth();
  return <To to={`${user?.account_type === "hr" ? "/app" : "/me"}/settings/${id}`}>{children}</To>;
}
