import { Suspense, useLayoutEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigationType } from "react-router";
import { motion } from "framer-motion";
import { buttonVariants } from "@/components/ui/button";
import { MarketingMotion } from "@/components/marketing/motion";
import { SIDE_PATH, SIGNUP_PATH, TravelLink, TravelProvider } from "@/components/marketing/travel";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { homeFor, useAuth } from "@/context/auth";
import { cn } from "@/lib/utils";

const navItem = (current: boolean) =>
  cn("relative flex h-11 items-center text-label transition-colors", current ? "text-foreground" : "text-muted-foreground hover:text-foreground");

/** The dot from the logo, sitting under the page you're on. */
const Here = () => (
  <motion.span
    layoutId="nav-core"
    aria-hidden
    className="absolute -bottom-0.5 left-1/2 -ml-1 h-2 w-2 rounded-full bg-primary"
    transition={{ type: "spring", stiffness: 260, damping: 26 }}
  />
);

export function MarketingLayout() {
  return (
    <MarketingMotion>
      <TravelProvider>
        <Chrome />
      </TravelProvider>
    </MarketingMotion>
  );
}

function Chrome() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const how = useNavigationType();
  const main = useRef<HTMLElement>(null);

  // A new page starts at its top, with keyboard and screen reader focus on its content.
  // Going back or forward keeps the position the browser remembers.
  const shown = useRef(pathname);
  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (how !== "POP") window.scrollTo({ top: 0, behavior: "instant" });
    main.current?.focus({ preventScroll: true });
  }, [pathname, how]);
  // Sign-up and sign-in open at their top too, also when reached from the end of a long page.
  useLayoutEffect(() => () => window.scrollTo({ top: 0, behavior: "instant" }), []);

  const side = (to: string, text: string) => (
    <TravelLink to={to} aria-current={pathname === to ? "page" : undefined} className={navItem(pathname === to)}>
      {text}
      {pathname === to && <Here />}
    </TravelLink>
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-border bg-background">
        <div className="container flex h-16 items-center justify-between gap-3">
          <TravelLink to="/" aria-label="Orbit Talent home" className="flex h-11 items-center">
            <Logo variant="full" height={26} className={cn("hidden", user ? "sm:inline-flex" : "xs:inline-flex")} />
            <Logo variant="symbol" height={28} className={user ? "sm:hidden" : "xs:hidden"} />
          </TravelLink>
          <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
            {side(SIDE_PATH.seeker, "Job seekers")}
            {side(SIDE_PATH.hiring, "Hiring teams")}
            <NavLink to="/pricing" className={({ isActive }) => navItem(isActive)}>
              {({ isActive }) => <>Pricing{isActive && <Here />}</>}
            </NavLink>
            {/* On tablets there's only room for three; the footer has it too. */}
            <NavLink to="/about" className={({ isActive }) => cn(navItem(isActive), "hidden lg:flex")}>
              {({ isActive }) => <>About us{isActive && <Here />}</>}
            </NavLink>
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            {user ? (
              <Link to={homeFor(user)} className={buttonVariants({ size: "sm" })}>
                Back to my account
              </Link>
            ) : (
              // Their place is kept while we check whether someone is signed in.
              <div className={cn("flex items-center gap-1", loading && "invisible")}>
                <Link to="/signin" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  Sign in
                </Link>
                {/* Job hunters stay on their side; everyone else can still switch on the sign-up page. */}
                <Link
                  to={pathname === SIDE_PATH.seeker ? SIGNUP_PATH.seeker : SIGNUP_PATH.hiring}
                  className={cn(buttonVariants({ size: "sm" }), "hidden sm:inline-flex")}
                >
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="flex-1 overflow-x-clip outline-none [&_p]:text-pretty">
        <Suspense key={pathname} fallback={<div role="status" aria-label="Loading" className="min-h-screen" />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="border-t border-border py-10">
        <div className="container flex flex-col items-start justify-between gap-5 text-caption text-muted-foreground sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Logo variant="symbol" height={24} />
            <div>
              <p>© {new Date().getFullYear()} Orbit Talent</p>
              {!["/pricing", "/about", "/privacy", "/help", "/contact"].includes(pathname) && <p>The people, jobs and scores on this page are examples.</p>}
            </div>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
            {([[SIDE_PATH.seeker, "Job seekers"], [SIDE_PATH.hiring, "Hiring teams"]] as const).map(([to, text]) => (
              <TravelLink key={to} to={to} className="flex h-11 items-center hover:text-foreground">{text}</TravelLink>
            ))}
            <Link to="/pricing" className="flex h-11 items-center hover:text-foreground">Pricing</Link>
            <Link to="/about" className="flex h-11 items-center hover:text-foreground">About us</Link>
            <Link to="/privacy" className="flex h-11 items-center hover:text-foreground">Privacy</Link>
            <Link to="/help" className="flex h-11 items-center hover:text-foreground">Help</Link>
            <Link to="/contact" className="flex h-11 items-center hover:text-foreground">Write to us</Link>
            {!user && <Link to="/signin" className="flex h-11 items-center hover:text-foreground">Sign in</Link>}
          </nav>
        </div>
      </footer>
    </div>
  );
}
