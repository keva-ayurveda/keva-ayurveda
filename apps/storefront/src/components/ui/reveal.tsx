"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

/*
 * Scroll-triggered entrances without an animation library: an IntersectionObserver flips the element from a hidden
 * inline style (opacity 0, offset) to its resting one, and a CSS transition on opacity and transform carries it in.
 * The offsets, durations, curve and viewport thresholds are the ones the Motion version used, so pages look the same.
 *
 * Reduced motion: once the browser reports `prefers-reduced-motion: reduce`, the elements carry no inline style at all,
 * so they are simply shown, with no animation and no hidden start. The server (and the hydration pass) always sends
 * the hidden start, exactly as before.
 */

export const EASE = [0.22, 1, 0.36, 1] as const;
const EASE_CSS = `cubic-bezier(${EASE.join(",")})`;

/** The inline styles of one hidden → shown transition of opacity and transform. */
function entrance(shown: boolean, hiddenTransform: string, seconds: number, delaySeconds: number): CSSProperties {
  return {
    opacity: shown ? 1 : 0,
    transform: shown ? "none" : hiddenTransform,
    transitionProperty: "opacity, transform",
    transitionDuration: `${seconds}s`,
    transitionTimingFunction: EASE_CSS,
    transitionDelay: `${delaySeconds}s`,
  };
}

/**
 * Reports `el` entering the viewport (`onChange(true)`) and, with `repeat`, leaving it again (`onChange(false)`).
 * Without `repeat` the watch stops after the first entry. A browser without IntersectionObserver shows the element at once.
 */
function watchInView(el: Element, options: { threshold: number; rootMargin: string; repeat: boolean }, onChange: (inView: boolean) => void) {
  if (typeof IntersectionObserver === "undefined") {
    onChange(true);
    return () => {};
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          onChange(true);
          if (!options.repeat) io.disconnect();
        } else if (options.repeat) {
          onChange(false);
        }
      }
    },
    { threshold: options.threshold, rootMargin: options.rootMargin },
  );
  io.observe(el);
  return () => io.disconnect();
}

/** Scroll-triggered entrance: children fade and rise (or slide in from the right) once they enter the viewport. Honors reduced motion. */
export function Reveal({
  children,
  delay = 0,
  slow = false,
  from = "bottom",
  repeat = false,
  className,
}: {
  children: React.ReactNode;
  /** ms */
  delay?: number;
  /** longer, deeper rise for showpiece sections */
  slow?: boolean;
  from?: "bottom" | "right" | "left";
  /** replay every time it scrolls into view */
  repeat?: boolean;
  className?: string;
}) {
  const reduce = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchInView(el, { threshold: 0.12, rootMargin: "0px 0px -8% 0px", repeat }, setInView);
  }, [repeat]);

  const hiddenTransform = from === "right" ? "translateX(72px)" : from === "left" ? "translateX(-72px)" : `translateY(${slow ? 40 : 28}px)`;
  return (
    <div ref={ref} className={cn(className)} style={reduce ? undefined : entrance(inView, hiddenTransform, slow ? 1.1 : 0.8, delay / 1000)}>
      {children}
    </div>
  );
}

type SetDelay = (seconds: number) => void;
type StaggerState = {
  shown: boolean;
  reduce: boolean | null;
  /** A child joins the stagger; the parent tells it its start delay once the list scrolls into view. */
  register: (el: HTMLElement, setDelay: SetDelay) => () => void;
};
const StaggerContext = createContext<StaggerState | null>(null);

/** Parent that staggers its <StaggerItem/> children as it scrolls into view. */
export function Stagger({
  children,
  className,
  gap = 0.09,
  delay = 0,
  as = "div",
}: {
  children: React.ReactNode;
  className?: string;
  /** seconds between children */
  gap?: number;
  delay?: number;
  as?: "div" | "ul" | "ol";
}) {
  const reduce = usePrefersReducedMotion();
  // the list element itself, kept in state so the effect below can start once it is mounted
  const [el, setEl] = useState<HTMLElement | null>(null);
  const items = useRef(new Map<HTMLElement, SetDelay>());
  const [shown, setShown] = useState(false);

  const register = useCallback((el: HTMLElement, setDelay: SetDelay) => {
    items.current.set(el, setDelay);
    return () => {
      items.current.delete(el);
    };
  }, []);

  useEffect(() => {
    if (!el) return;
    return watchInView(el, { threshold: 0.1, rootMargin: "0px 0px -6% 0px", repeat: false }, (inView) => {
      if (!inView) return;
      // children in document order: the i-th starts after delay + i × gap seconds
      const ordered = [...items.current.keys()].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      ordered.forEach((item, i) => items.current.get(item)?.(delay + i * gap));
      setShown(true);
    });
  }, [el, delay, gap]);

  const state = useMemo<StaggerState>(() => ({ shown, reduce, register }), [shown, reduce, register]);
  const Tag = as;
  return (
    <Tag ref={setEl} className={className}>
      <StaggerContext.Provider value={state}>{children}</StaggerContext.Provider>
    </Tag>
  );
}

export function StaggerItem({ children, className, as = "div", y = 28 }: { children: React.ReactNode; className?: string; as?: "div" | "li"; y?: number }) {
  const parent = useContext(StaggerContext);
  const register = parent?.register;
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [delaySeconds, setDelaySeconds] = useState(0);

  useEffect(() => {
    if (!el || !register) return;
    return register(el, setDelaySeconds);
  }, [el, register]);

  // Outside a <Stagger/> there is nothing to wait for, so the item is simply shown.
  const style = !parent || parent.reduce ? undefined : entrance(parent.shown, `translateY(${y}px) scale(0.97)`, 0.8, delaySeconds);
  const Tag = as;
  return (
    <Tag ref={setEl} className={className} style={style}>
      {children}
    </Tag>
  );
}
