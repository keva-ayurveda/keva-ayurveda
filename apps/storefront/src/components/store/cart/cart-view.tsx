"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { ArrowLeft, ArrowRight, Banknote, Lock, ShieldCheck } from "lucide-react";
import { ecommerce } from "@store/analytics";
import { trackedItem, useCart } from "@store/storefront-kit/react";
import { Container } from "@/components/ui/container";
import { OrderTotals } from "@/components/store/checkout/order-totals";
import { cn } from "@/lib/cn";
import { CartLineItem } from "./cart-line-item";
import { DiscountCodeField } from "./discount-code-field";
import { EmptyCart } from "./empty-cart";
import { formatInr } from "./money";
import { useCartSettling } from "./use-cart-ready";
import { useCartSummary } from "./use-cart-summary";

function CheckoutLink({ blocked, className }: { blocked: boolean; className?: string }) {
  return (
    <Link
      href="/checkout"
      onClick={(e) => blocked && e.preventDefault()}
      aria-disabled={blocked || undefined}
      className={cn(
        "inline-flex min-h-13 items-center justify-center gap-2 rounded-full bg-forest-900 px-7 text-base font-semibold text-ivory shadow-soft transition-[background-color,translate] duration-300 hover:-translate-y-0.5 hover:bg-forest-800",
        blocked && "pointer-events-none opacity-50",
        className,
      )}
    >
      <Lock aria-hidden className="size-4" />
      Checkout
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

/** The full cart page: every line, a discount code and the order summary. */
export function CartView() {
  const { cart, count } = useCart();
  const { totals, pending, discountError, blocked } = useCartSummary();
  const lines = useMemo(() => cart?.lines ?? [], [cart?.lines]);
  const hasLines = lines.length > 0;

  // view_cart once per visit, when there is something to view.
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current || !lines.length) return;
    reported.current = true;
    ecommerce.cartViewed({ items: lines.map((l) => trackedItem(l)), surface: "page" });
  }, [lines]);

  // Before the provider has read the stored cart token, "empty" would be a guess.
  const settling = useCartSettling() && !hasLines;

  return (
    <section aria-labelledby="cart-title" className="pb-12 pt-6 sm:pb-32 sm:pt-14 lg:pb-24">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
              <span aria-hidden className="h-px w-8 bg-current opacity-60" />
              Shop
            </p>
            <h1 id="cart-title" className="text-4xl text-forest-950 sm:text-5xl">
              Your cart
            </h1>
            {hasLines && (
              <p className="mt-3 text-ink-soft">
                {count} {count === 1 ? "item" : "items"}
              </p>
            )}
          </div>
          <Link
            href="/shop"
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-sm font-medium text-gold-700 underline-offset-4 hover:underline"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Continue shopping
          </Link>
        </div>

        {settling ? (
          <div className="mt-7 sm:mt-10 grid gap-8 lg:grid-cols-[1fr_24rem]" aria-busy="true" aria-label="Loading your cart">
            <div className="h-72 animate-pulse rounded-3xl bg-cream motion-reduce:animate-none" />
            <div className="h-72 animate-pulse rounded-3xl bg-cream motion-reduce:animate-none" />
          </div>
        ) : !hasLines ? (
          <div className="mt-7 sm:mt-10 rounded-3xl bg-cream/60">
            <EmptyCart />
          </div>
        ) : (
          <div className="mt-7 sm:mt-10 grid items-start gap-8 lg:grid-cols-[1fr_24rem] lg:gap-10">
            <div className="rounded-3xl border border-forest-900/10 bg-card/70 px-5 shadow-soft sm:px-7">
              <ul className="divide-y divide-forest-900/10" aria-label="Items in your cart">
                {lines.map((line) => (
                  <CartLineItem key={line.id} line={line} variant="page" />
                ))}
              </ul>
            </div>

            <aside
              aria-labelledby="cart-summary-title"
              className="rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft lg:sticky lg:top-28"
            >
              <h2 id="cart-summary-title" className="font-display text-2xl text-forest-950">
                Order summary
              </h2>
              <DiscountCodeField totals={totals} discountError={discountError} className="mt-4" />
              {totals && <OrderTotals totals={totals} pending={pending} className="mt-4" />}
              {blocked && (
                <p className="mt-4 rounded-xl bg-destructive/8 px-3 py-2 text-sm text-destructive">
                  An item isn’t available in that quantity. Update it to continue.
                </p>
              )}
              <CheckoutLink blocked={blocked} className="mt-6 hidden w-full lg:inline-flex" />
              <ul className="mt-6 space-y-3 border-t border-forest-900/10 pt-5 text-sm text-ink-soft">
                <li className="flex gap-3">
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-700" />
                  Secure online payment by UPI, card or netbanking through Razorpay.
                </li>
                <li className="flex gap-3">
                  <Banknote aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-700" />
                  Cash on Delivery where our courier offers it. You’ll see the options for your PIN code at checkout.
                </li>
              </ul>
            </aside>
          </div>
        )}
      </Container>

      {/* Phones: the total and the way forward stay in reach while scrolling the lines. Opaque and
          above the site's floating call/chat buttons (z-40), which would otherwise sit on the CTA. */}
      {hasLines && totals && (
        <div className="fixed inset-x-0 bottom-0 z-[45] border-t border-forest-900/10 bg-ivory px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-12px_32px_-16px_rgb(13_31_23/0.25)] lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-4">
            <div className="min-w-0">
              <p className="text-xs text-ink-soft">Total</p>
              <p className={cn("font-display text-xl font-semibold tabular-nums text-forest-950", pending && "opacity-60")}>
                {formatInr(totals.totalAmount)}
              </p>
            </div>
            <CheckoutLink blocked={blocked} className="min-h-14 flex-1" />
          </div>
        </div>
      )}
    </section>
  );
}
