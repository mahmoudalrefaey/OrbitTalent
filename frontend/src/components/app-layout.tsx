import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { motion, MotionConfig } from "framer-motion";
import { PageOutlet } from "@/components/page-outlet";
import { Briefcase, ClipboardCheck, FileText, House, Plus, Settings, Sun, UserRound, Users, type LucideIcon } from "lucide-react";
import { useArrangement, useLayout, type Layout } from "@/lib/prefs";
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

/** What the page leaves room for in each layout: a menu at the side, a bar at the top. Anything
 *  that sticks to the top or avoids the menu reads these two. Below `lg` the menu is always at the
 *  bottom of the screen, and the bar with the logo scrolls away with the page. */
const ROOM: Record<Layout, string> = {
  side: "lg:[--menu-w:248px] lg:[--bar-h:64px]",
  slim: "lg:[--menu-w:96px]",
  top: "lg:[--bar-h:68px]",
  floating: "lg:[--bar-h:80px]",
};

/** Pages that open their parts in place keep their position when only the part changes. Slim side
 *  shows each settings section as a page of its own. */
const pageOf = (pathname: string, layout: Layout) =>
  layout === "slim" ? pathname : pathname.replace(/^(\/(?:me|app)\/settings)\/.*$/, "$1");

interface MenuProps {
  nav: NavItem[];
  home: string;
  homeLabel: string;
  footer: ReactNode;
}

function Shell(menu: MenuProps) {
  const { pathname } = useLocation();
  const layout = useLayout();
  const arrangement = useArrangement();
  const mainRef = useRef<HTMLElement>(null);
  const was = useRef(pathname);
  const Menu = MENUS[layout];

  // On route change, move focus to the main region so keyboard and
  // screen-reader users start at the new page (REDESIGN_BLUEPRINT §8).
  useEffect(() => {
    const before = was.current;
    was.current = pathname;
    if (pageOf(before, arrangement) === pageOf(pathname, arrangement)) return;
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [pathname, arrangement]);

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("min-h-screen bg-background [--bar-h:0px] [--menu-w:0px]", ROOM[layout])}>
        <a href="#main" className="skip-link">
          Skip to content
        </a>

        <Menu {...menu} />

        <div className="lg:pl-[var(--menu-w)]">
          <header
            className={cn(
              "relative z-20 flex h-16 items-center justify-between border-b border-border bg-background/95 px-4 sm:px-6 lg:sticky lg:top-0 lg:px-8",
              layout !== "side" && "lg:hidden"
            )}
          >
            <Link to={menu.home} className="lg:hidden" aria-label={menu.homeLabel}>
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
          {menu.nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={tabItem}>
              <n.icon className="h-5 w-5" aria-hidden />
              {n.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </MotionConfig>
  );
}

function SideMenu({ nav, home, homeLabel, footer }: MenuProps) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-card lg:flex">
      <Link to={home} className="flex h-16 items-center px-5" aria-label={homeLabel}>
        <Logo variant="full" height={26} />
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-1 px-3 pt-2">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={sideItem}>
            <n.icon className="h-5 w-5" aria-hidden /> {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto border-t border-border p-3">{footer}</div>
    </aside>
  );
}

/** A narrow ink strip of icons with their names under them. */
function SlimMenu({ nav, home, homeLabel }: MenuProps) {
  const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FBF8F4]";
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[96px] flex-col items-center bg-[#17153B] py-4 text-[#F3EFEA] dark:border-r dark:border-border lg:flex">
      <Link to={home} aria-label={homeLabel} className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-md", ring)}>
        <Logo variant="symbol" height={32} onDark />
      </Link>
      <nav aria-label="Main" className="mt-4 flex min-h-0 w-full flex-col gap-1.5 overflow-y-auto px-2">
        {nav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cn(
                "flex min-h-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg text-[12px] font-medium transition-colors duration-quick",
                isActive ? "bg-[#FBF8F4] font-semibold text-[#17153B] focus-visible:ring-[#B93D22]" : "text-[#F3EFEA]/80 hover:bg-white/10 hover:text-[#F3EFEA]",
                ring
              )
            }
          >
            {({ isActive }) => (
              <>
                <n.icon className={cn("h-[22px] w-[22px]", isActive && "text-[#B93D22]")} strokeWidth={1.75} aria-hidden />
                {n.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex shrink-0 flex-col items-center gap-2 pt-3">
        <ThemeToggle className="text-[#F3EFEA] hover:bg-white/10 hover:text-[#F3EFEA]" />
        <UserMenu beside />
      </div>
    </aside>
  );
}

function TopMenu({ nav, home, homeLabel }: MenuProps) {
  return (
    <header className="sticky top-0 z-30 hidden border-b border-border bg-card lg:block">
      <div className="mx-auto flex h-[67px] max-w-[1200px] items-center gap-10 px-8">
        <Link to={home} aria-label={homeLabel} className="flex h-11 items-center">
          <Logo variant="full" height={26} />
        </Link>
        <nav aria-label="Main" className="flex h-full gap-2">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center px-3 text-body transition-colors duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  isActive ? "font-semibold text-foreground" : "font-medium text-muted-foreground hover:text-foreground"
                )
              }
            >
              {({ isActive }) => (
                <>
                  {n.label}
                  {isActive && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-primary-strong" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

/** A rounded bar in the top middle; the mark slides to the page you're on. */
function FloatingMenu({ nav, home, homeLabel }: MenuProps) {
  return (
    <header className="sticky top-0 z-30 hidden h-20 items-center justify-between bg-background px-8 lg:flex">
      <Link to={home} aria-label={homeLabel} className="flex h-11 w-24 items-center">
        <Logo variant="symbol" height={34} />
      </Link>
      <nav aria-label="Main" className="flex rounded-full border border-border bg-card p-1.5 shadow-overlay">
        {nav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cn(
                "relative flex h-11 items-center rounded-full px-4 text-label transition-colors duration-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive ? "font-semibold text-background" : "text-muted-foreground hover:text-foreground"
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="menu-here"
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-foreground"
                    transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}
                <span className="relative flex items-center gap-2">
                  <n.icon className="h-[18px] w-[18px]" aria-hidden /> {n.label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="flex w-24 items-center justify-end gap-1">
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}

const MENUS: Record<Layout, (p: MenuProps) => ReactNode> = {
  side: SideMenu,
  slim: SlimMenu,
  top: TopMenu,
  floating: FloatingMenu,
};
