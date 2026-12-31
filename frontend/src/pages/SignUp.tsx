import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mail,
  Lock,
  User as UserIcon,
  Building2,
  Briefcase,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Search,
  MailCheck,
} from "lucide-react";
import type { AccountType } from "@/api/client";
import { homeFor, useAuth } from "@/context/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Progress } from "@/components/ui/misc";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { AuthBrandPanel } from "@/components/auth-panel";
import { ResendConfirmation } from "@/components/confirm-email";
import { CvConsent, PrivacyFooter } from "@/components/cv-consent";
import { GoogleButton } from "@/components/google-button";
import { useToast } from "@/components/toast";
import { DETAIL_MAX, tidy } from "@/lib/details";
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

const STRENGTH_LABELS = ["Weak", "Weak", "Fair", "Good", "Strong"] as const;

/** 0-4 password strength score. */
function scorePassword(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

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

const TYPES: { value: AccountType; label: string; hint: string; icon: typeof Briefcase }[] = [
  { value: "hr", label: "I'm hiring", hint: "Screen and rank CVs for your roles", icon: Briefcase },
  { value: "candidate", label: "I'm job hunting", hint: "Check and tailor your own CV", icon: Search },
];

export default function SignUp() {
  const { user, register, signInWithGoogle } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [accountType, setAccountType] = useState<AccountType>(
    params.get("as") === "candidate" ? "candidate" : "hr"
  );
  const [sentTo, setSentTo] = useState<string | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [direction, setDirection] = useState<1 | -1>(1);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // A hiring team's own role and company, changed later in Settings.
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");

  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; password?: boolean }>(
    {}
  );
  const [emailConflict, setEmailConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [withGoogle, setWithGoogle] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Job seekers agree to how their CV is used before an account exists.
  const [agreed, setAgreed] = useState(false);
  const [agreementMissing, setAgreementMissing] = useState(false);
  const mustAgree = accountType === "candidate" && !agreed;

  // Set when the email has to be corrected. From step 2 the field isn't on the page yet, so it
  // takes the focus when it appears, however long the change of step takes.
  const correctEmail = useRef(false);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const emailField = useCallback((el: HTMLInputElement | null) => {
    emailRef.current = el;
    if (el && correctEmail.current) {
      correctEmail.current = false;
      el.focus();
    }
  }, []);
  const agreeRef = useRef<HTMLInputElement>(null);

  // Already authenticated → bounce to the app, unless Google's answer is being handled.
  const leaving = useRef(false);
  useEffect(() => {
    if (user && !leaving.current) nav(homeFor(user), { replace: true });
  }, [user, nav]);

  function askToAgree() {
    setAgreementMissing(true);
    agreeRef.current?.focus();
  }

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

  const emailValid = EMAIL_RE.test(email);
  const passwordLongEnough = password.length >= 8;
  const strength = scorePassword(password);

  const emailError =
    !email.trim()
      ? "Email is required"
      : !emailValid
      ? "Enter a valid email address"
      : null;
  const passwordError =
    !password
      ? "Password is required"
      : !passwordLongEnough
      ? "Use at least 8 characters"
      : null;

  const nameGiven = !!name.trim();
  const showNameError = touched.name && !nameGiven;
  const showEmailError =
    (touched.email && emailError) || (emailConflict ? "This email is already in use" : null);
  const showPasswordError = touched.password && passwordError;

  const canContinue = nameGiven && emailValid && passwordLongEnough;

  function goToStep2() {
    setTouched({ name: true, email: true, password: true });
    setFormError(null);
    if (!canContinue) return;
    if (mustAgree) return askToAgree();
    // Job seekers have nothing more to fill in.
    if (accountType === "candidate") {
      createAccount();
      return;
    }
    setDirection(1);
    setStep(2);
  }

  function backToStep1() {
    setDirection(-1);
    setStep(1);
  }

  async function createAccount(work?: { company: string; job_title: string }) {
    setFormError(null);
    setSubmitting(true);
    try {
      const { needsConfirmation } = await register(
        email.trim(),
        password,
        name.trim(),
        choiceOf(accountType),
        work
      );
      if (needsConfirmation) {
        setSentTo(email.trim());
        return;
      }
      nav(accountType === "candidate" ? "/start" : "/onboarding", { replace: true });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
      if (err instanceof Error && /already in use/i.test(err.message)) {
        setEmailConflict(true);
        setDirection(-1);
        setStep(1);
        setTouched((t) => ({ ...t, email: true }));
        if (emailRef.current) emailRef.current.focus();
        else correctEmail.current = true;
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleStep2Submit(e: FormEvent) {
    e.preventDefault();
    createAccount({ company: tidy(company), job_title: tidy(role) });
  }

  const slideVariants = {
    enter: (dir: 1 | -1) => ({ x: dir * 40, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (dir: 1 | -1) => ({ x: dir * -40, opacity: 0 }),
  };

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
                  We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>.
                  Open it on this device to finish creating your account. It can take a minute to arrive;
                  check your spam folder too.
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
            {/* Header + step indicator */}
            <div className="mb-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {`Step ${step} of 2`}
                </span>
                <div className="flex gap-1.5" aria-hidden>
                  <span
                    className={cn(
                      "h-1.5 w-8 rounded-full transition-colors",
                      step >= 1 ? "bg-primary" : "bg-muted"
                    )}
                  />
                  <span
                    className={cn(
                      "h-1.5 w-8 rounded-full transition-colors",
                      step >= 2 ? "bg-primary" : "bg-muted"
                    )}
                  />
                </div>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {step === 1 ? "Create your account" : "Tell us a bit about you"}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {step === 1
                  ? "It only takes a minute to get started."
                  : "Optional — this helps tailor Orbit Talent. You can skip it."}
              </p>
            </div>

            <AnimatePresence>
              {formError && (
                <motion.div
                  initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                  animate={{ opacity: 1, height: "auto", marginBottom: 24 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="relative overflow-hidden">
              <AnimatePresence mode="wait" custom={direction}>
                {step === 1 ? (
                  <motion.div
                    key="step1"
                    custom={direction}
                    variants={slideVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.3, ease: "easeInOut" }}
                  >
                    {/* Which side, then how: the same choice counts for Google and for email. */}
                    <div className="mb-6 space-y-5">
                      <fieldset className="space-y-1.5">
                        <legend className="mb-1.5 text-sm font-medium text-foreground">
                          What brings you here?
                        </legend>
                        <div className="grid grid-cols-2 gap-2">
                          {TYPES.map((t) => (
                            <label
                              key={t.value}
                              className={cn(
                                "flex cursor-pointer flex-col gap-1 rounded-lg border px-3 py-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
                                accountType === t.value
                                  ? "border-primary bg-primary-tint text-primary-tint-foreground"
                                  : "border-border hover:bg-secondary"
                              )}
                            >
                              <input
                                type="radio"
                                name="account-type"
                                value={t.value}
                                checked={accountType === t.value}
                                onChange={() => setAccountType(t.value)}
                                className="sr-only"
                              />
                              <span className="flex items-center gap-2 text-sm font-semibold">
                                <t.icon className="h-4 w-4" aria-hidden /> {t.label}
                              </span>
                              <span className="text-xs text-muted-foreground">{t.hint}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    </div>

                    <GoogleButton text="signup_with" onToken={handleGoogle} busy={withGoogle} />

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        goToStep2();
                      }}
                      noValidate
                      className="space-y-5"
                    >
                      {/* Name */}
                      <div className="space-y-1.5">
                        <Label htmlFor="name">Name</Label>
                        <div className="relative">
                          <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="name"
                            type="text"
                            autoComplete="name"
                            placeholder="Jane Doe"
                            maxLength={DETAIL_MAX}
                            className="pl-9"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                            required
                            aria-invalid={!!showNameError}
                            aria-describedby={showNameError ? "name-error" : undefined}
                          />
                        </div>
                        {showNameError && (
                          <p id="name-error" className="flex items-center gap-1.5 text-xs text-danger">
                            <AlertCircle className="h-3.5 w-3.5" />
                            Name is required
                          </p>
                        )}
                      </div>

                      {/* Email */}
                      <div className="space-y-1.5">
                        <Label htmlFor="email">Email</Label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="email"
                            ref={emailField}
                            type="email"
                            autoComplete="email"
                            placeholder={accountType === "hr" ? "you@company.com" : "you@example.com"}
                            className={cn(
                              "pl-9",
                              emailConflict &&
                                "border-danger focus-visible:ring-danger"
                            )}
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (emailConflict) setEmailConflict(false);
                            }}
                            onBlur={() =>
                              setTouched((t) => ({ ...t, email: true }))
                            }
                            aria-invalid={!!showEmailError}
                            aria-describedby={
                              showEmailError ? "email-error" : undefined
                            }
                          />
                        </div>
                        <AnimatePresence>
                          {showEmailError && (
                            <motion.p
                              id="email-error"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="flex items-center gap-1.5 text-xs text-danger"
                            >
                              <AlertCircle className="h-3.5 w-3.5" />
                              {showEmailError}
                            </motion.p>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* Password */}
                      <div className="space-y-1.5">
                        <Label htmlFor="password">Password</Label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="Create a password"
                            className="px-9"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onBlur={() =>
                              setTouched((t) => ({ ...t, password: true }))
                            }
                            aria-invalid={!!showPasswordError}
                            aria-describedby="password-help"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((s) => !s)}
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>

                        {/* Strength meter */}
                        <AnimatePresence>
                          {password && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: "auto" }}
                              exit={{ opacity: 0, height: 0 }}
                              className="space-y-1 overflow-hidden pt-1"
                            >
                              <Progress value={(strength / 4) * 100} label="Password strength" />
                              <div className="flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">
                                  Password strength
                                </span>
                                <span
                                  className={cn(
                                    "text-xs font-medium",
                                    strength <= 1
                                      ? "text-danger"
                                      : strength === 2
                                      ? "text-warning"
                                      : "text-success"
                                  )}
                                >
                                  {STRENGTH_LABELS[strength]}
                                </span>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <AnimatePresence>
                          {showPasswordError ? (
                            <motion.p
                              id="password-help"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="flex items-center gap-1.5 text-xs text-danger"
                            >
                              <AlertCircle className="h-3.5 w-3.5" />
                              {passwordError}
                            </motion.p>
                          ) : (
                            <p
                              id="password-help"
                              className="text-xs text-muted-foreground"
                            >
                              At least 8 characters
                            </p>
                          )}
                        </AnimatePresence>
                      </div>

                      {accountType === "candidate" && (
                        <CvConsent ref={agreeRef} checked={agreed} onChange={setAgreed} problem={agreementMissing ? "Tick this box to continue." : null} />
                      )}

                      <Button
                        type="submit"
                        size="lg"
                        className="w-full"
                        disabled={!canContinue || submitting || withGoogle}
                      >
                        {accountType === "candidate" ? (
                          submitting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Creating account…
                            </>
                          ) : (
                            <>
                              Create account
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )
                        ) : (
                          <>
                            Continue
                            <ArrowRight className="h-4 w-4" />
                          </>
                        )}
                      </Button>
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="step2"
                    custom={direction}
                    variants={slideVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.3, ease: "easeInOut" }}
                  >
                    <form onSubmit={handleStep2Submit} className="space-y-5">
                      {/* Company */}
                      <div className="space-y-1.5">
                        <Label htmlFor="company">
                          Company{" "}
                          <span className="font-normal text-muted-foreground">
                            (optional)
                          </span>
                        </Label>
                        <div className="relative">
                          <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="company"
                            type="text"
                            autoComplete="organization"
                            placeholder="Acme Inc."
                            maxLength={DETAIL_MAX}
                            className="pl-9"
                            value={company}
                            onChange={(e) => setCompany(e.target.value)}
                          />
                        </div>
                      </div>

                      {/* Role */}
                      <div className="space-y-1.5">
                        <Label htmlFor="role">
                          Your role{" "}
                          <span className="font-normal text-muted-foreground">
                            (optional)
                          </span>
                        </Label>
                        <div className="relative">
                          <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="role"
                            type="text"
                            autoComplete="organization-title"
                            placeholder="Recruiter, Hiring Manager…"
                            maxLength={DETAIL_MAX}
                            className="pl-9"
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-3 rounded-lg bg-secondary/60 px-4 py-3 text-xs text-muted-foreground">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                        <span>
                          We&apos;ll never share your details. You can change
                          these anytime in Settings.
                        </span>
                      </div>

                      <div className="space-y-3">
                        <Button
                          type="submit"
                          size="lg"
                          className="w-full"
                          disabled={submitting}
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Creating account…
                            </>
                          ) : (
                            <>
                              Create account
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </Button>

                        <div className="flex items-center justify-between">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={backToStep1}
                            disabled={submitting}
                          >
                            <ArrowLeft className="h-4 w-4" />
                            Back
                          </Button>
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={() => createAccount()}
                            disabled={submitting}
                          >
                            Skip for now
                          </Button>
                        </div>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link
                to="/signin"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Sign in
              </Link>
            </p>
            {accountType === "hr" && <PrivacyFooter />}
            </>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
