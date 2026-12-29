import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type Theme = "light" | "dark";
/** "system" follows the device, and changes with it. */
export type ThemeChoice = Theme | "system";

interface ThemeCtx {
  /** What is shown now. */
  theme: Theme;
  choice: ThemeChoice;
  setChoice: (c: ThemeChoice) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeCtx | undefined>(undefined);
// index.html reads this too, before the first paint.
const STORAGE_KEY = "orbittalent-theme";
const deviceIsDark = () => window.matchMedia("(prefers-color-scheme: dark)");

function savedChoice(): ThemeChoice {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(savedChoice);
  const [device, setDevice] = useState<Theme>(() => (deviceIsDark().matches ? "dark" : "light"));
  const theme = choice === "system" ? device : choice;

  useEffect(() => {
    const query = deviceIsDark();
    const follow = () => setDevice(query.matches ? "dark" : "light");
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    if (choice === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  }, [choice]);

  const value = useMemo(
    () => ({ theme, choice, setChoice, toggle: () => setChoice(theme === "dark" ? "light" : "dark") }),
    [theme, choice]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeCtx {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
