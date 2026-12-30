import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A window over the page, and a sheet from the bottom on phones (DESIGN_SYSTEM §8.6). The browser
 * keeps the focus inside. `onClose` decides what Esc and the close button do, so a form can ask
 * before it loses anything.
 */
export function Dialog({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current!;
    const back = document.activeElement as HTMLElement | null;
    dialog.showModal();
    const field = dialog.querySelector<HTMLElement>(
      "[data-body] :is(input:not([type=hidden]), select, textarea):not(:disabled)"
    );
    (field ?? dialog.querySelector("h2"))?.focus();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
      dialog.close();
      back?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        // A file picker inside the window also sends "cancel".
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-xl border border-border bg-card p-0 text-foreground shadow-modal backdrop:bg-[#17153B]/40 open:animate-dialog-in dark:backdrop:bg-black/60 sm:m-auto sm:max-w-[520px] sm:rounded-xl"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-center justify-between gap-4 px-5 pb-3 pt-5 sm:px-6">
          <h2 id={id} tabIndex={-1} className="text-title-md focus:outline-none">
            {title}
          </h2>
          <Button type="button" size="icon" variant="ghost" className="-mr-2.5" aria-label="Close" onClick={onClose}>
            <X aria-hidden />
          </Button>
        </header>
        <div data-body className="space-y-4 overflow-y-auto px-5 pb-5 pt-1 sm:px-6">
          {children}
        </div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-4 sm:px-6">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
