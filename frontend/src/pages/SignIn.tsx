import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { homeFor, isUnconfirmed, useAuth, type User } from "@/context/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { AuthBrandPanel } from "@/components/auth-panel";
import { ResendConfirmation } from "@/components/confirm-email";
import { PrivacyLink } from "@/components/cv-consent";
import { GoogleButton } from "@/components/google-button";
import { errorText } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const VALUE_PROPS = [
  "Hiring teams see who fits a role, and exactly why",
  "Job seekers see what their CV covers, and what's missing",
  "Plain-language explanations, never a bare score",
];

/** Brand panel shown at lg+, shared with SignUp. */
function BrandPanel({ headline, subline }: { headline: string; subline: string }) {
  return <AuthBrandPanel headline={headline} subline={subline} points={VALUE_PROPS} />;
}

export default function SignIn() {
  const { user, login, signInWithGoogle } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>(
    {}
  );
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [withGoogle, setWithGoogle] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Set when sign-in failed only because this address isn't confirmed yet.
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);

  // Already authenticated → bounce to the app, unless Google's answer is being handled.
  const leaving = useRef(false);
  useEffect(() => {
    if (user && !leaving.current) nav(homeFor(user), { replace: true });
  }, [user, nav]);

  function enter(u: User) {
    const home = homeFor(u);
    // Only return to a page in this person's own area.
    nav(from && from.startsWith(home) ? from : home, { replace: true });
  }

  async function handleGoogle(credential: string, code: string) {
    setFormError(null);
    setUnconfirmed(null);
    setWithGoogle(true);
    leaving.current = true;
    try {
      enter((await signInWithGoogle(credential, code)).user);
    } catch (err) {
      leaving.current = false;
      setFormError(errorText(err));
      setWithGoogle(false);
    }
  }

  const emailError =
    !email.trim()
      ? "Email is required"
      : !EMAIL_RE.test(email)
      ? "Enter a valid email address"
      : null;
  const passwordError = !password ? "Password is required" : null;

  const showEmailError = (touched.email || submitted) && emailError;
  const showPasswordError = (touched.password || submitted) && passwordError;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    setUnconfirmed(null);
    if (emailError || passwordError) return;

    setSubmitting(true);
    try {
      enter(await login(email.trim(), password));
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Something went wrong. Please try again."
      );
      if (isUnconfirmed(err)) setUnconfirmed(email.trim());
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-background">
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

            <div className="mb-8">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Welcome back
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Sign in to pick up where you left off.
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
                  {unconfirmed && (
                    <div className="mt-3">
                      <ResendConfirmation email={unconfirmed} />
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <GoogleButton text="signin_with" onToken={handleGoogle} busy={withGoogle} />

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Email */}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    aria-invalid={!!showEmailError}
                    aria-describedby={showEmailError ? "email-error" : undefined}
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
                      {emailError}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-4">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    to="/forgot-password"
                    state={{ email: email.trim() }}
                    className="text-sm font-medium text-link underline-offset-4 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="px-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                    aria-invalid={!!showPasswordError}
                    aria-describedby={
                      showPasswordError ? "password-error" : undefined
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <AnimatePresence>
                  {showPasswordError && (
                    <motion.p
                      id="password-error"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      className="flex items-center gap-1.5 text-xs text-danger"
                    >
                      <AlertCircle className="h-3.5 w-3.5" />
                      {passwordError}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting || withGoogle}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <p className="mt-8 text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{" "}
              <Link
                to="/signup"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Sign up
              </Link>
            </p>
            <p className="mt-3 text-center text-sm">
              <PrivacyLink>Privacy</PrivacyLink>
            </p>
          </motion.div>
        </div>
      </div>

      <BrandPanel
        headline="See who fits, and why."
        subline="The same clear answers for the people hiring and the people applying."
      />
    </div>
  );
}
