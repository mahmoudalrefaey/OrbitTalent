import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn("text-label transition-colors", isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground");

export function MarketingLayout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-border bg-background/95">
        <div className="container flex h-16 items-center justify-between gap-3">
          <Link to="/" aria-label="OrbitTalent home">
            <Logo variant="full" height={26} className="hidden xs:inline-flex" />
            <Logo variant="symbol" height={28} className="xs:hidden" />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            <NavLink to="/" end className={navLink}>Product</NavLink>
            <NavLink to="/pricing" className={navLink}>Pricing</NavLink>
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Link to="/signin" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
            <Link to="/signup" className={cn(buttonVariants({ size: "sm" }), "hidden sm:inline-flex")}>
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        <Outlet key={pathname} />
      </main>

      <footer className="border-t border-border py-10">
        <div className="container flex flex-col items-start justify-between gap-4 text-caption text-muted-foreground sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <Logo variant="symbol" height={20} />
            <span>© {new Date().getFullYear()} OrbitTalent</span>
          </div>
          <nav aria-label="Footer" className="flex gap-6">
            <Link to="/pricing" className="hover:text-foreground">Pricing</Link>
            <Link to="/signin" className="hover:text-foreground">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
