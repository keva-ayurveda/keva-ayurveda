import type { PaymentMethod, Totals } from "@store/storefront-kit";
import { cn } from "@/lib/cn";
import { formatInr } from "@/components/store/cart/money";

/** What a COD order charges online up front, clamped to the total exactly as the API does. */
export function codAdvance(totals: Totals): number {
  const advance = Math.min(totals.config.codAdvanceAmount, totals.totalAmount);
  // Below Razorpay's ₹1 floor the API takes the order on trust, with no advance.
  return advance >= 100 ? advance : 0;
}

/**
 * Subtotal, discounts, shipping, GST and total, exactly as the API quoted them. Nothing here is
 * added up on the client.
 */
export function OrderTotals({
  totals,
  method,
  pending,
  shippingPending,
  compact = false,
  className,
}: {
  totals: Totals;
  /** Shows the COD advance split when "cod". */
  method?: PaymentMethod;
  /** The figures are being re-quoted: dim them so a stale total isn't read as final. */
  pending?: boolean;
  /** Shipping depends on details not entered yet. */
  shippingPending?: boolean;
  /** Tighter rows, for the cart drawer. */
  compact?: boolean;
  className?: string;
}) {
  const inclusive = totals.config.taxInclusive !== false;
  const advance = method === "cod" ? codAdvance(totals) : 0;
  const row = cn("flex items-baseline justify-between gap-4", compact ? "py-1" : "py-1.5");

  return (
    <div className={cn("text-sm", className)} aria-busy={pending || undefined}>
      <dl className={cn("transition-opacity duration-200", pending && "opacity-60")}>
        <div className={row}>
          <dt className="text-ink-soft">Subtotal</dt>
          <dd className="tabular-nums text-forest-950">{formatInr(totals.subtotalAmount)}</dd>
        </div>
        {totals.appliedDiscounts.map((d) => (
          <div key={d.id} className={row}>
            <dt className="text-ink-soft">
              {d.code ? (
                <>
                  Code <span className="font-semibold tracking-wide text-forest-900">{d.code}</span>
                </>
              ) : (
                d.title
              )}
            </dt>
            <dd className="tabular-nums font-medium text-gold-700">
              <span className="sr-only">minus </span>−{formatInr(d.amount)}
            </dd>
          </div>
        ))}
        <div className={row}>
          <dt className="text-ink-soft">Shipping</dt>
          <dd className="tabular-nums text-forest-950">
            {shippingPending && totals.shippingAmount === 0
              ? "Calculated at checkout"
              : totals.shippingAmount === 0
                ? "Free"
                : formatInr(totals.shippingAmount)}
          </dd>
        </div>
        {!inclusive && totals.taxAmount > 0 && (
          <div className={row}>
            <dt className="text-ink-soft">GST</dt>
            <dd className="tabular-nums text-forest-950">{formatInr(totals.taxAmount)}</dd>
          </div>
        )}
        <div className={cn(row, "border-t border-forest-900/10", compact ? "mt-1.5 pt-2.5" : "mt-2 pt-3")}>
          <dt className="font-display text-base font-medium text-forest-950">Total</dt>
          <dd className={cn("font-display font-semibold tabular-nums text-forest-950", compact ? "text-lg" : "text-xl")}>
            {formatInr(totals.totalAmount)}
          </dd>
        </div>
        {advance > 0 && (
          <>
            <div className={row}>
              <dt className="text-ink-soft">Pay now to confirm</dt>
              <dd className="tabular-nums font-medium text-forest-950">{formatInr(advance)}</dd>
            </div>
            <div className={row}>
              <dt className="text-ink-soft">Pay in cash on delivery</dt>
              <dd className="tabular-nums font-medium text-forest-950">{formatInr(totals.totalAmount - advance)}</dd>
            </div>
          </>
        )}
      </dl>
      {inclusive && totals.taxAmount > 0 && (
        <p className="mt-1 text-xs text-ink-soft">Includes {formatInr(totals.taxAmount)} GST</p>
      )}
    </div>
  );
}
