"use client";

import { useEffect, useMemo, useState } from "react";
import { useCart } from "@store/storefront-kit/react";
import type { CartLine, PaymentMethod, Totals } from "@store/storefront-kit";
import { storeApi } from "@/lib/store";

/** `POST /v1/checkout/quote`: the cart priced for one payment method and code, by the server. */
export interface Quote {
  totals: Totals;
  lines: CartLine[];
  itemCount: number;
  discountError: string | null;
  /** False when the API has no Razorpay keys: no online payment and no COD advance. */
  razorpayAvailable: boolean;
  /** Non-null when a line is prescription-only and the store's prescription gate is on. */
  prescriptionMode: "upload" | "approved" | null;
}

interface Result {
  key: string;
  quote: Quote | null;
  error: unknown;
}

/**
 * Re-quote whenever the cart's lines, the payment method or the code change. Totals are the
 * server's call (tax, shipping, automatic offers), so the page never adds them up itself.
 *
 * `pending` is true from the moment the inputs change until their quote arrives; the last good
 * quote stays in `quote` meanwhile, so figures don't blink to empty on every stepper tap.
 */
export function useQuote(method: PaymentMethod, code: string | null, enabled = true) {
  const { cart, stored } = useCart();
  const signature = useMemo(
    () => (cart?.lines ?? []).map((l) => `${l.id}:${l.quantity}`).join(","),
    [cart?.lines],
  );
  const key = stored && signature ? `${stored.id}|${signature}|${method}|${code ?? ""}` : "";
  const [result, setResult] = useState<Result>({ key: "", quote: null, error: null });

  useEffect(() => {
    if (!enabled || !stored || !key) return;
    let alive = true;
    storeApi
      .request<Quote>("/v1/checkout/quote", {
        body: { cartId: stored.id, paymentMethod: method, code },
        cartToken: stored.token,
      })
      .then((quote) => {
        if (alive) setResult({ key, quote, error: null });
      })
      .catch((error: unknown) => {
        if (alive) setResult((prev) => ({ key, quote: prev.quote, error }));
      });
    return () => {
      alive = false;
    };
  }, [enabled, stored, key, method, code]);

  return {
    quote: enabled && key ? result.quote : null,
    pending: enabled && !!key && result.key !== key,
    error: result.key === key ? result.error : null,
  };
}
