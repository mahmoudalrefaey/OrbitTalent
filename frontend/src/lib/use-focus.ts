import { useEffect, useRef } from "react";

/** Moves focus to a new screen's heading, so keyboard and screen reader users start there. */
export function useHeadingFocus(screen: unknown) {
  const ref = useRef<HTMLHeadingElement>(null);
  const shown = useRef(screen);
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    ref.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [screen]);
  return ref;
}
