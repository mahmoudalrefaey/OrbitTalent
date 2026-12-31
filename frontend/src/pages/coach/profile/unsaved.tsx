import { useCallback, useEffect, useRef } from "react";
import { useBlocker, type Location } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/** Asks before someone leaves with changes that aren't saved. `leaving` says which moves count. */
export function useUnsaved(leaving: (from: Location, to: Location) => boolean) {
  const dirty = useRef(false);
  const onDirty = useCallback((now: boolean) => {
    dirty.current = now;
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty.current && leaving(currentLocation, nextLocation));
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, []);

  const dialog = blocker.state === "blocked" && (
    <Dialog
      title="Leave without saving?"
      onClose={() => blocker.reset()}
      footer={
        <>
          <Button type="button" variant="quiet-danger" onClick={() => blocker.proceed()}>
            Leave without saving
          </Button>
          <Button type="button" onClick={() => blocker.reset()}>
            Keep editing
          </Button>
        </>
      }
    >
      <p className="text-body text-copy">What you changed in this section isn&apos;t saved yet.</p>
    </Dialog>
  );
  return { dirty, onDirty, dialog };
}
