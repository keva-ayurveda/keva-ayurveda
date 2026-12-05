"use client";

import type { CartLine, PaymentMethod, Totals } from "@store/storefront-kit";
import { DiscountCodeField } from "@/components/store/cart/discount-code-field";
import { formatInr } from "@/components/store/cart/money";
import { ProductThumb } from "@/components/store/cart/product-thumb";
import { OrderTotals } from "./order-totals";

/** Line items, discount code and the server's totals for the chosen payment method. */
export function CheckoutSummary({
  lines,
  totals,
  method,
  pending,
  discountError,
}: {
  lines: CartLine[];
  totals: Totals | null;
  method: PaymentMethod;
  pending: boolean;
  discountError: string | null;
}) {
  return (
    <div>
      <ul className="divide-y divide-forest-900/10" aria-label="Items in your order">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-4 py-3.5">
            <div className="relative">
              <ProductThumb path={l.imagePath} alt="" className="size-16" sizes="64px" />
              <span
                aria-hidden
                className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-forest-900 px-1 text-[11px] font-semibold tabular-nums text-ivory ring-2 ring-card"
              >
                {l.quantity}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-medium leading-snug text-forest-950">{l.productTitle}</p>
              <p className="mt-0.5 text-xs text-ink-soft">
                {l.variantTitle ? `${l.variantTitle} · ` : ""}Qty {l.quantity}
              </p>
            </div>
            <p className="shrink-0 text-sm font-medium tabular-nums text-forest-950">{formatInr(l.lineTotal)}</p>
          </li>
        ))}
      </ul>
      <DiscountCodeField
        method={method}
        totals={totals}
        discountError={discountError}
        className="mt-3 border-t border-forest-900/10 pt-4"
      />
      {totals ? (
        <OrderTotals totals={totals} method={method} pending={pending} className="mt-4 border-t border-forest-900/10 pt-3" />
      ) : (
        <div className="mt-4 space-y-2 border-t border-forest-900/10 pt-4" aria-hidden>
          <div className="h-4 w-full animate-pulse rounded bg-cream motion-reduce:animate-none" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-cream motion-reduce:animate-none" />
          <div className="h-6 w-full animate-pulse rounded bg-cream motion-reduce:animate-none" />
        </div>
      )}
    </div>
  );
}
