import { createContext, useContext, useState, type MouseEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useLocation, useNavigate, type LinkProps } from "react-router";
import { CORAL, CREAM, INK, useCalm } from "./motion";

/** The two sides of the site. Each has its own home page and its own way into sign-up. */
export type Side = "seeker" | "hiring";
export const SIDE_PATH: Record<Side, string> = { seeker: "/job-seekers", hiring: "/hiring-teams" };
export const SIGNUP_PATH: Record<Side, string> = { seeker: "/signup?as=candidate", hiring: "/signup" };

const PAGES: Record<string, (() => Promise<unknown>) | undefined> = {
  [SIDE_PATH.seeker]: () => import("@/pages/JobSeekers"),
  [SIDE_PATH.hiring]: () => import("@/pages/HiringTeams"),
};

/** Fetches a home page's code early, so it's ready by the time the colour has filled the screen. */
export const preload = (to: string) => void PAGES[to]?.().catch(() => {});

type Point = { x: number; y: number };
const TravelContext = createContext<(to: string, from?: Point) => void>(() => {});

/** Goes to a page by letting its colour flood the screen from a point. */
export const useTravel = () => useContext(TravelContext);

/** True for an ordinary click, false when the visitor asked for a new tab or window. */
export const isPlainClick = (e: MouseEvent) => e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** Two colours follow each other across the screen; the last one is the colour the next page opens with. */
const FLOOD: Record<string, string[]> = {
  [SIDE_PATH.seeker]: [CREAM, CORAL],
  [SIDE_PATH.hiring]: [CORAL, INK],
};

export function TravelProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const calm = useCalm();
  const [flood, setFlood] = useState<(Point & { to: string; reach: number }) | null>(null);

  const arrive = async (to: string) => {
    try {
      await PAGES[to]?.();
    } catch {
      // The page's code couldn't be fetched, for example because the site was updated
      // since this tab opened. A full page load gets the current version.
      window.location.assign(to);
      return;
    }
    navigate(to);
    window.setTimeout(() => setFlood(null), 60);
  };

  const travel = (to: string, from?: Point) => {
    if (flood) return;
    if (to === pathname) {
      window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
      return;
    }
    if (calm) {
      void arrive(to);
      return;
    }
    preload(to);
    // A link opened from the keyboard has no position, so it floods from the middle.
    const x = from?.x || window.innerWidth / 2;
    const y = from?.y || window.innerHeight / 2;
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 20;
    setFlood({ to, x, y, reach });
  };

  const colours = flood ? (FLOOD[flood.to] ?? [INK, CORAL]) : [];
  return (
    <TravelContext.Provider value={travel}>
      {children}
      <AnimatePresence>
        {flood && (
          <motion.div key="flood" aria-hidden className="fixed inset-0 z-50 overflow-hidden" exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
            {/* Circles that scale up, because the graphics card can do that alone. An animated clip-path
                redraws the whole screen for every frame, which dropped half of them. */}
            {colours.map((c, i) => (
              <motion.div
                key={c}
                className="absolute rounded-full will-change-transform"
                style={{ background: c, width: flood.reach * 2, height: flood.reach * 2, left: flood.x - flood.reach, top: flood.y - flood.reach }}
                initial={{ transform: "scale(0)" }}
                animate={{ transform: "scale(1)" }}
                transition={{ duration: 0.8, delay: i * 0.13, ease: [0.65, 0, 0.2, 1] }}
                onAnimationComplete={i === colours.length - 1 ? () => void arrive(flood.to) : undefined}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </TravelContext.Provider>
  );
}

/** A normal link (it opens in a new tab, copies and works by keyboard) that floods on an ordinary click. */
export function TravelLink({ to, ...props }: Omit<LinkProps, "to" | "onClick"> & { to: string }) {
  const travel = useTravel();
  return (
    <Link
      {...props}
      to={to}
      onPointerEnter={() => preload(to)}
      onFocus={() => preload(to)}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        travel(to, { x: e.clientX, y: e.clientY });
      }}
    />
  );
}
