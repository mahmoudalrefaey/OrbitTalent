import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { PageOutlet } from "@/components/page-outlet";
import { Briefcase, ClipboardCheck, FileText, House, Plus, Settings, Sun, UserRound, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/user-menu";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end: boolean;
}

/** Primary destinations (REDESIGN_BLUEPRINT §3.1). URLs stay stable. */
const HR_NAV: NavItem[] = [
  { to: "/app", label: "Today", icon: Sun, end: true },
  { to: "/app/jobs", label: "Roles", icon: Briefcase, end: false },
  { to: "/app/search", label: "People", icon: Users, end: false },
  { to: "/app/settings", label: "Settings", icon: Settings, end: false },
];

const sideItem = ({ isActive }: { isActive: boolean }) =>
  cn(
    "relative flex h-11 items-center gap-3 rounded-md px-3 text-label transition-colors duration-quick",
    isActive
      ? "bg-primary-tint font-semibold text-primary-tint-foreground before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-primary-strong"
      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
  );

const tabItem = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-medium",
    isActive ? "text-primary" : "text-muted-foreground"
  );

/** Job seeker area: their next step, CVs, assessments, profile and settings. */
const COACH_NAV: NavItem[] = [
  { to: "/me", label: "Home", icon: House, end: true },
  { to: "/me/cvs", label: "My CVs", icon: FileText, end: false },
  { to: "/me/assessments", label: "Assessments", icon: ClipboardCheck, end: false },
  { to: "/me/profile", label: "Profile", icon: UserRound, end: false },
  { to: "/me/settings", label: "Settings", icon: Settings, end: false },
];

export function AppLayout() {
  return (
    <Shell
      nav={HR_NAV}
      home="/app"
      homeLabel="Orbit Talent, go to Today"
      footer={
        <Link
          to="/onboarding"
          className="flex h-11 items-center gap-3 rounded-md px-3 text-label text-link hover:bg-secondary"
        >
          <Plus className="h-5 w-5" aria-hidden /> Set up a new role
        </Link>
      }
    />
  );
}

export function CoachLayout() {
  return (
    <Shell
      nav={COACH_NAV}
      home="/me"
      homeLabel="Orbit Talent, go to Home"
      footer={
        <Link
          to="/me/assess"
          className="flex h-11 items-center gap-3 rounded-md px-3 text-label text-link hover:bg-secondary"
        >
          <Plus className="h-5 w-5" aria-hidden /> Check my CV for a job
        </Link>
      }
    />
  );
}

function Shell({
  nav: NAV,
  home,
  homeLabel,
  footer,
}: {
  nav: NavItem[];
  home: string;
  homeLabel: string;
  footer: ReactNode;
}) {
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);

  // On route change, move focus to the main region so keyboard and
  // screen-reader users start at the new page (REDESIGN_BLUEPRINT §8).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="min-h-screen bg-background">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-card lg:flex">
        <Link to={home} className="flex h-16 items-center px-5" aria-label={homeLabel}>
          <Logo variant="full" height={26} />
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-1 px-3 pt-2">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={sideItem}>
              <n.icon className="h-5 w-5" aria-hidden /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-border p-3">{footer}</div>
      </aside>

      <div className="lg:pl-[248px]">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background/95 px-4 sm:px-6 lg:px-8">
          <Link to={home} className="lg:hidden" aria-label={homeLabel}>
            <Logo variant="symbol" height={28} />
          </Link>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>

        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-6 focus:outline-none sm:px-6 lg:px-8 lg:pb-12 lg:pt-8"
        >
          <PageOutlet />
        </main>
      </div>

      {/* Mobile / tablet bottom tab bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={tabItem}>
            <n.icon className="h-5 w-5" aria-hidden />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
