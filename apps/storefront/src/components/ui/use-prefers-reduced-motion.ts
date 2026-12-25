"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const getSnapshot = () => window.matchMedia(QUERY).matches;
const getServerSnapshot = () => null;

/**
 * Whether the device asks for less motion. `null` on the server and during hydration (so the markup matches what was
 * sent), then the live setting (`true` / `false`), following the OS switch while the page is open. Callers that need a
 * plain boolean use `?? false`, which treats "not known yet" as "motion allowed".
 */
export function usePrefersReducedMotion(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, getSnapshot, getServerSnapshot);
}
