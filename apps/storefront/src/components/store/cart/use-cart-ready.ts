"use client";

import { useSyncExternalStore } from "react";
import { useCart } from "@store/storefront-kit/react";
import { CART_STORAGE_KEY } from "@/lib/store";

const noop = () => () => {};
const hasStoredCart = () => {
  try {
    return !!localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    return false;
  }
};

/**
 * True while the cart is still being read. The kit's provider loads the stored cart in an effect,
 * so its very first render says "no cart" even when there is one; without this, the cart page and
 * checkout would flash "Your cart is empty" on every visit.
 */
export function useCartSettling(): boolean {
  const { cart, stored, loading } = useCart();
  // Re-read on every render (the provider re-renders us whenever the cart changes).
  const tokenSaved = useSyncExternalStore(noop, hasStoredCart, () => null);
  if (tokenSaved === null) return true; // server render and hydration
  if (!tokenSaved || cart) return false;
  return loading || !stored;
}
