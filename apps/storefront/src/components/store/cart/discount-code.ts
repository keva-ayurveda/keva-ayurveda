"use client";

import { useCallback, useSyncExternalStore } from "react";

/*
 * The shopper's discount code, shared by the cart drawer, the cart page and checkout.
 *
 * The API does not store a code on the cart: every quote and the checkout call take it as an
 * argument. So the storefront remembers it, next to the cart token, and sends it each time.
 * localStorage so it survives a reload; cleared with the cart once an order is placed.
 */

const KEY = "keva_cart_code";
const listeners = new Set<() => void>();
/** Fallback when storage is blocked (some private modes), so the code still works on this page. */
let memory: string | null = null;

function read(): string | null {
  try {
    return localStorage.getItem(KEY) || null;
  } catch {
    return memory;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab applying or removing a code.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function setDiscountCode(code: string | null) {
  memory = code;
  try {
    if (code) localStorage.setItem(KEY, code);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: `memory` carries it */
  }
  listeners.forEach((l) => l());
}

/** The applied code (null when none), and a setter. Null on the server and during hydration. */
export function useDiscountCode(): [string | null, (code: string | null) => void] {
  const code = useSyncExternalStore(subscribe, read, () => null);
  const set = useCallback((next: string | null) => setDiscountCode(next), []);
  return [code, set];
}
