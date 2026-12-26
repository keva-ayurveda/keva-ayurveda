"use client";

import { useId, useState } from "react";
import { Loader2, Tag, X } from "lucide-react";
import { ecommerce } from "@store/analytics";
import { checkDiscountCode, INPUT_ATTRS, VALIDATION_MESSAGES } from "@store/core";
import type { PaymentMethod, Totals } from "@store/storefront-kit";
import { useCart } from "@store/storefront-kit/react";
import { storeApi } from "@/lib/store";
import { cn } from "@/lib/cn";
import { useDiscountCode } from "./discount-code";
import { formatInr } from "./money";

/**
 * "Have a discount code?" Checked against the cart by the API before it is kept, so a typo is
 * caught here rather than silently ignored at checkout.
 */
export function DiscountCodeField({
  method = "prepaid",
  totals,
  discountError,
  className,
}: {
  method?: PaymentMethod;
  /** Totals quoted with the applied code, to show what it saves. */
  totals?: Totals | null;
  /** The quote's verdict on the applied code, when the cart has changed since it was applied. */
  discountError?: string | null;
  className?: string;
}) {
  const { stored } = useCart();
  const [applied, setApplied] = useDiscountCode();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const errorId = useId();

  async function apply() {
    const code = value.trim().toUpperCase();
    // The shared shape rule (@store/core) first, so a typo never reaches the API.
    const problem = checkDiscountCode(code);
    if (problem) {
      setError(problem === VALIDATION_MESSAGES.required ? "Enter a code first." : problem);
      return;
    }
    if (!stored) return;
    setBusy(true);
    setError("");
    try {
      const res = await storeApi.cart.applyDiscount(stored.id, stored.token, code, method);
      if (res.discountError) {
        ecommerce.couponResult({ applied: false, code, reason: res.discountError });
        setError(`“${code}” can’t be used with this cart. Check the code, or the offer’s conditions.`);
      } else {
        ecommerce.couponResult({ applied: true, code });
        setApplied(code);
        setValue("");
        setOpen(false);
      }
    } catch {
      ecommerce.couponResult({ applied: false, code, reason: "request_failed" });
      setError("We couldn’t check the code just now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (applied) {
    const saved = totals?.appliedDiscounts.find((d) => d.code?.toUpperCase() === applied.toUpperCase());
    return (
      <div className={className}>
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5",
            discountError ? "border-destructive/30 bg-destructive/5" : "border-gold-500/30 bg-sage-100/70",
          )}
        >
          <p className="flex min-w-0 items-center gap-2 text-sm text-forest-950">
            <Tag aria-hidden className="size-4 shrink-0 text-gold-700" />
            <span className="truncate">
              <span className="font-semibold tracking-wide">{applied}</span>
              {discountError ? (
                <span className="text-destructive"> no longer applies</span>
              ) : saved ? (
                <span className="text-ink-soft"> · saves {formatInr(saved.amount)}</span>
              ) : (
                <span className="text-ink-soft"> applied</span>
              )}
            </span>
          </p>
          <button
            type="button"
            onClick={() => setApplied(null)}
            className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-white/70 hover:text-forest-950"
            aria-label={`Remove discount code ${applied}`}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
        {discountError && (
          <p className="mt-2 text-sm text-destructive">
            The cart has changed and this code’s conditions aren’t met any more. Remove it, or adjust your cart.
          </p>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className={cn(
          "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full text-sm font-medium text-gold-700 underline-offset-4 hover:underline",
          className,
        )}
      >
        <Tag aria-hidden className="size-4" />
        Have a discount code?
      </button>
    );
  }

  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-forest-950">
        Discount code
      </label>
      <div className="flex gap-2">
        <input
          {...INPUT_ATTRS.discountCode}
          id={inputId}
          // Opened deliberately, so take the shopper straight to the field.
          autoFocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError("");
          }}
          onKeyDown={(e) => {
            // Inside the checkout form Enter would submit the order; here it means "apply".
            if (e.key === "Enter") {
              e.preventDefault();
              void apply();
            }
          }}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className="h-12 min-w-0 flex-1 rounded-xl border border-forest-900/20 bg-white/80 px-4 text-base uppercase tracking-wide text-forest-950 placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-soft/70 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive"
          placeholder="Enter code"
        />
        <button
          type="button"
          onClick={() => void apply()}
          disabled={busy}
          className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-forest-900 px-5 text-sm font-semibold text-ivory transition-colors hover:bg-forest-800 disabled:cursor-wait disabled:opacity-80"
        >
          {busy && <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
          Apply
        </button>
      </div>
      <p id={errorId} role="alert" className={cn("mt-2 text-sm text-destructive", !error && "sr-only")}>
        {error}
      </p>
    </div>
  );
}
