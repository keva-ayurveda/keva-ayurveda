"use client";

import { useCart } from "@store/storefront-kit/react";
import { useDiscountCode } from "./discount-code";
import { useQuote } from "./use-quote";

/**
 * Totals for the cart drawer and cart page: priced for online payment (the default at checkout),
 * with the shopper's code when there is one. Without a code the provider's own cart already
 * carries those totals, so no extra request is made.
 */
export function useCartSummary() {
  const { cart } = useCart();
  const [code] = useDiscountCode();
  const { quote, pending } = useQuote("prepaid", code, !!code);

  const totals = (code ? quote?.totals : null) ?? cart?.totals ?? null;
  // A stepper tap moves the lines at once but the provider's totals only on the server's answer:
  // until the two agree, the figures are being recalculated.
  const linesSum = (cart?.lines ?? []).reduce((n, l) => n + l.lineTotal, 0);
  const stale = !!totals && !!cart && linesSum !== totals.subtotalAmount;

  return {
    totals,
    pending: (code && pending) || stale,
    discountError: code ? (quote?.discountError ?? null) : null,
    blocked: (cart?.lines ?? []).some((l) => !l.inStock),
  };
}
