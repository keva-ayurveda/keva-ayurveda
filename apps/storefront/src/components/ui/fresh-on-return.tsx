"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Gives its children a fresh start every time the page they are on is left (Keva, 26 Dec 2026). With Cache Components
 * Next keeps the last three pages mounted, hidden in an <Activity>, so a half-filled form would come back filled in
 * when the visitor returns, by a link or by Back. Hiding runs effect cleanups as unmounting does: the cleanup changes
 * the key, and the children mount anew, empty, when the page shows again.
 */
export function FreshOnReturn({ children }: { children: ReactNode }) {
  const [round, setRound] = useState(0);
  const shownAt = useRef(0);
  useLayoutEffect(() => {
    shownAt.current = performance.now();
    return () => {
      // Development's StrictMode runs this cleanup at once after the first mount: that is not the page being left.
      if (performance.now() - shownAt.current > 100) setRound((n) => n + 1);
    };
  }, []);
  // A full page load left behind and brought back by the browser's own back/forward cache keeps every script
  // state too: start afresh then as well.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setRound((n) => n + 1);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  return <Fragment key={round}>{children}</Fragment>;
}
