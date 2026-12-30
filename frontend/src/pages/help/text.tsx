import type { ReactNode } from "react";
import { Link } from "react-router";
import { useAuth } from "@/context/auth";

/** One language's version of the Help page. Help.test.tsx keeps the versions in step. */
export interface HelpText {
  lang: "en" | "ar";
  dir: "ltr" | "rtl";
  title: string;
  description: string;
  intro: string;
  write: string;
  groups: { id: string; title: string; items: Question[] }[];
  form: FormText;
}
export interface Question {
  id: string;
  q: string;
  /** Paragraphs. */
  a: ReactNode[];
}
export interface FormText {
  title: string;
  about: string;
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
  another: string;
}

/** What the free plan allows. tests/test_help_facts.py on the server fails if these differ. */
export const LIMITS = { checks: 5, tailorings: 3, cvs: 10, sizeMB: 5, pages: 10, uploads: 500, atOnce: 10 };

const link = "font-medium text-link underline underline-offset-4";
export const To = ({ to, children }: { to: string; children: string }) => <Link to={to} className={link}>{children}</Link>;

/** A settings section, on the side of the person who's signed in. */
export function ToSetting({ id, children }: { id: string; children: string }) {
  const { user } = useAuth();
  return <To to={`${user?.account_type === "hr" ? "/app" : "/me"}/settings/${id}`}>{children}</To>;
}
