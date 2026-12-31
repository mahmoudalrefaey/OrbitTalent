import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { motion } from "framer-motion";
import { ArrowRight, Mail, MailCheck } from "lucide-react";
import type { AccountType } from "@/api/client";
import { homeFor, isEmailRefused, useAuth } from "@/context/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { AuthBrandPanel } from "@/components/auth-panel";
import { ResendConfirmation } from "@/components/confirm-email";
import { PrivacyFooter } from "@/components/cv-consent";
import { InlineAlert } from "@/components/feedback";
import { GoogleButton } from "@/components/google-button";
import { SideChoice } from "@/components/side-choice";
import { useToast } from "@/components/toast";
import { choiceOf } from "@/lib/privacy";
import { cn, errorText } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const VALUE_PROPS: Record<AccountType, string[]> = {
  hr: [
    "Set up your first role and meet candidates in minutes",
    "Every fit comes with its reasons, so you can explain decisions",
    "Your roles and candidates stay private to your team",
  ],
  candidate: [
    "See how your CV fits a job, requirement by requirement",
    "Get concrete, honest suggestions, never invented experience",
    "Your CVs are private: no employer can see them",
  ],
};

function BrandPanel({ type }: { type: AccountType }) {
  return type === "hr" ? (
    <AuthBrandPanel
      headline="Find the people who fit, faster."
      subline="Orbit Talent reads every CV and explains who lines up with your role, so you spend your time talking to the right people."
      points={VALUE_PROPS.hr}
    />
  ) : (
    <AuthBrandPanel
      headline="Make your CV fit the job you want."
      subline="Paste a job description and Orbit Talent shows what your CV already covers, what's missing, and how to say it better, in your own words and your own layout."
      points={VALUE_PROPS.candidate}
    />
  );
}

/** Joining by email starts with the address alone. The name, password and agreement come after
 *  the link is opened (FinishJoining), when we know the address is theirs. */
export default function SignUp() {
  const { user, register, signInWithGoogle } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [accountType, setAccountType] = useState<AccountType>(
    params.get("as") === "candidate" ? "candidate" : "hr"
  );
  const [sentTo, setSentTo] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  /** Why this address can't be used. */
  const [refused, setRefused] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [withGoogle, setWithGoogle] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  // Already authenticated → bounce to the app, unless Google's answer is being handled.
  const leaving = useRef(false);
  useEffect(() => {
    if (user && !leaving.current) nav(homeFor(user), { replace: true });
  }, [user, nav]);

  async function handleGoogle(credential: string, code: string) {
    setFormError(null);
    setWithGoogle(true);
    leaving.current = true;
    try {
      const { user: u, isNew } = await signInWithGoogle(credential, code, choiceOf(accountType));
      if (u.account_type !== accountType)
        toast({
          tone: "info",
          message: `This email already has a ${u.account_type === "hr" ? "hiring" : "job seeker"} account, so we signed you in there.`,
        });
      nav(isNew && accountType === "hr" ? "/onboarding" : homeFor(u), { replace: true });
    } catch (err) {
      leaving.current = false;
      setFormError(errorText(err));
      setWithGoogle(false);
    }
  }

  const address = email.trim();
  const emailProblem = !address
    ? "Email is required"
    : !EMAIL_RE.test(address)
      ? "Enter a valid email address"
      : null;
  const emailError = refused ?? (submitted ? emailProblem : null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    setRefused(null);
    if (emailProblem) return emailRef.current?.focus();
    setSubmitting(true);
    try {
      await register(address, accountType);
      setSentTo(address);
    } catch (err) {
      if (isEmailRefused(err)) {
        setRefused(errorText(err));
        emailRef.current?.focus();
      } else setFormError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-background">
      <BrandPanel type={accountType} />

      {/* Form side */}
      <div className="relative flex w-full flex-col lg:w-1/2">
        <div className="absolute right-4 top-4 z-10">
          <ThemeToggle />
        </div>

        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="w-full max-w-md"
          >
            {/* Mobile logo */}
            <Link
              to="/"
              className="mb-8 flex w-fit items-center lg:hidden"
              aria-label="Orbit Talent home"
            >
              <Logo variant="full" height={32} />
            </Link>

            {sentTo ? (
              <div role="status" className="space-y-4">
                <MailCheck className="h-10 w-10 text-primary" aria-hidden />
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  Check your email
                </h1>
                <p className="text-sm text-muted-foreground">
                  We sent a link to <span className="font-medium text-foreground">{sentTo}</span>. Open
                  it to choose a password and finish your account. It works for 15 minutes. It can take a
                  minute to arrive; check your spam folder too.
                </p>
                <ResendConfirmation email={sentTo} />
                <Link
                  to="/signin"
                  className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  Back to sign in
                </Link>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <h1 className="text-2xl font-bold tracking-tight text-foreground">Create your account</h1>
                  <p className="mt-2 text-sm text-muted-foreground">It only takes a minute to get started.</p>
                </div>

                {formError && (
                  <div className="mb-6">
                    <InlineAlert tone="error" title="That didn't work">
                      {formError}
                    </InlineAlert>
                  </div>
                )}

                {/* Which side, then how: the same choice counts for Google and for email. */}
                <div className="mb-6">
                  <SideChoice value={accountType} onChange={setAccountType} />
                </div>

                <GoogleButton text="signup_with" onToken={handleGoogle} busy={withGoogle} />

                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="email"
                        ref={emailRef}
                        type="email"
                        autoComplete="email"
                        placeholder={accountType === "hr" ? "you@company.com" : "you@example.com"}
                        className={cn("pl-9", emailError && "border-danger focus-visible:ring-danger")}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setRefused(null);
                        }}
                        aria-invalid={!!emailError}
                        aria-describedby="email-help"
                      />
                    </div>
                    <p
                      id="email-help"
                      role={emailError ? "alert" : undefined}
                      className={emailError ? "text-xs text-danger" : "text-xs text-muted-foreground"}
                    >
                      {emailError ?? "We'll email you a link. You choose your password after opening it."}
                    </p>
                    {refused?.includes("already in use") && (
                      <Link
                        to="/forgot-password"
                        className="inline-block text-xs font-medium text-link underline-offset-4 hover:underline"
                      >
                        Can&apos;t get in? Choose a new password
                      </Link>
                    )}
                  </div>

                  <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={withGoogle}>
                    Continue
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>

                <p className="mt-6 text-center text-sm text-muted-foreground">
                  Already have an account?{" "}
                  <Link to="/signin" className="font-medium text-primary underline-offset-4 hover:underline">
                    Sign in
                  </Link>
                </p>
                <PrivacyFooter />
              </>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
