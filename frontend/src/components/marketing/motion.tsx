import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { MotionConfig, useReducedMotion } from "framer-motion";

/**
 * Motion for the public marketing pages (DESIGN_SYSTEM §7.1). The signed-in app follows
 * the calmer rules in §7 and must not import from this folder.
 */

/** The logo's colours. The marketing artwork keeps them in both themes. */
export const CORAL = "#FF6B4A";
export const INK = "#17153B";
export const CREAM = "#FBF8F4";
export const EASE = [0.16, 1, 0.3, 1] as const;

export function MarketingMotion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** True when the visitor's device asks for less motion: show the finished state straight away. */
export const useCalm = () => Boolean(useReducedMotion());

/** Counts 0…steps while `run` is true, and starts again when `key` changes. */
export function useSequence(steps: number, ms: number, run: boolean, key: string | number = 0) {
  const calm = useCalm();
  const [at, setAt] = useState({ key, step: 0 });
  useEffect(() => {
    if (!run || calm) return;
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setAt({ key, step });
      if (step >= steps) window.clearInterval(timer);
    }, ms);
    return () => window.clearInterval(timer);
  }, [steps, ms, run, key, calm]);
  if (calm) return steps;
  return at.key === key ? at.step : 0;
}

/** An element's inner size, kept up to date. Zero until it has been measured. */
export function useSize(ref: RefObject<HTMLElement>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** The last steady size, so that coming back to the page doesn't start from a taller one. */
let steady = { w: 0, h: 0 };

/** Like `useSize`, for an element as tall as the screen. On touch screens it keeps the smallest height
 *  seen, until the width changes. A phone's bars hide and show during scrolling, and Chrome on iPhones
 *  changes every viewport unit with them, svh too, so CSS alone can't hold the height still. */
export function useSteadySize(ref: RefObject<HTMLElement>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const measure = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      if (!touch || w !== steady.w || h < steady.h) steady = { w, h };
      setSize(steady);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
