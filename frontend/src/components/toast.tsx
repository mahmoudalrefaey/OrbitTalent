import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Toasts (DESIGN_SYSTEM §11.1): one sentence + an optional single action.
 * Success/info dismiss after 6s (10s when there is an action such as Undo),
 * paused on hover/focus; errors stay until dismissed.
 * Announced through a live region; toasts never take focus.
 */
type Tone = "success" | "info" | "error";
interface ToastItem {
  id: number;
  tone: Tone;
  message: string;
  action?: { label: string; onClick: () => void };
}

const Ctx = createContext<(t: Omit<ToastItem, "id">) => void>(() => {});

export function useToast() {
  return useContext(Ctx);
}

const ICONS = { success: CheckCircle2, info: Info, error: AlertCircle };
const ICON_CLS = { success: "text-success", info: "text-info", error: "text-danger" };

function Toast({ t, onClose }: { t: ToastItem; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  // Keep the latest onClose in a ref so parent re-renders don't restart the timer.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const hasAction = Boolean(t.action);
  useEffect(() => {
    if (t.tone === "error" || paused) return;
    const id = window.setTimeout(() => closeRef.current(), hasAction ? 10000 : 6000);
    return () => window.clearTimeout(id);
  }, [t.tone, paused, hasAction]);

  const Icon = ICONS[t.tone];
  return (
    <div
      className="pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-overlay animate-toast-in sm:w-[380px]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", ICON_CLS[t.tone])} aria-hidden />
      <p className="min-w-0 flex-1 text-body text-foreground">{t.message}</p>
      {t.action && (
        <button
          type="button"
          className="shrink-0 rounded-sm px-1 text-label font-semibold text-link hover:underline"
          onClick={() => {
            t.action!.onClick();
            onClose();
          }}
        >
          {t.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="-mr-1 shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const push = useCallback((t: Omit<ToastItem, "id">) => {
    const id = nextId.current++;
    setItems((prev) => [...prev.slice(-2), { ...t, id }]); // max 3 stacked
  }, []);
  const close = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:items-end lg:bottom-6"
        aria-live="polite"
        aria-relevant="additions"
      >
        {items.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className="w-full sm:w-auto">
            <Toast t={t} onClose={() => close(t.id)} />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
