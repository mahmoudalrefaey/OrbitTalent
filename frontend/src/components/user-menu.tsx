import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import { CircleHelp, LogOut, Settings, UserRound } from "lucide-react";
import { useAuth } from "@/context/auth";
import { cn } from "@/lib/utils";

/** Up to two letters for someone, from their name or else their email. */
export function initialsOf(name: string, email: string): string {
  const base = name.trim() || email;
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?").toUpperCase() + (parts[1]?.[0] ?? "").toUpperCase();
}

/** `beside`: opens to the right and upwards, for a button at the bottom of the side strip. */
export function UserMenu({ beside }: { beside?: boolean }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!user) return null;

  async function handleLogout() {
    setOpen(false);
    await logout();
    nav("/");
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        )}
        aria-label="Account menu"
        aria-expanded={open}
      >
        {initialsOf(user.name, user.email)}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className={cn(
              "absolute w-56 overflow-hidden rounded-lg border border-border bg-card shadow-overlay",
              beside ? "bottom-0 left-full ml-4" : "right-0 mt-2"
            )}
          >
            <div className="border-b border-border px-4 py-3">
              <div className="truncate text-sm font-medium text-foreground">
                {user.name || "Your account"}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {user.email}
              </div>
            </div>
            {user.account_type === "candidate" && (
              <Link
                to="/me/profile"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-secondary"
              >
                <UserRound className="h-4 w-4" aria-hidden /> Profile
              </Link>
            )}
            {user.account_type && (
              <Link
                to={user.account_type === "candidate" ? "/me/settings" : "/app/settings"}
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-secondary"
              >
                <Settings className="h-4 w-4" aria-hidden /> Settings
              </Link>
            )}
            <Link
              to="/help"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-secondary"
            >
              <CircleHelp className="h-4 w-4" aria-hidden /> Help
            </Link>
            <button
              onClick={handleLogout}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-secondary"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
