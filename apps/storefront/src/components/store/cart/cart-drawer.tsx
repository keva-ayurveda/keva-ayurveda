"use client";

import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import { useCart } from "@store/storefront-kit/react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { OrderTotals } from "@/components/store/checkout/order-totals";
import { cn } from "@/lib/cn";
import { CartLineItem } from "./cart-line-item";
import { DiscountCodeField } from "./discount-code-field";
import { EmptyCart } from "./empty-cart";
import { useCartSettling } from "./use-cart-ready";
import { useCartSummary } from "./use-cart-summary";

/**
 * The slide-in cart. Opened by the header button and by "Add to cart" anywhere on the site (the
 * kit's CartProvider owns `open`). A modal sheet: focus is trapped, Escape closes it, and focus
 * goes back to whatever opened it.
 */
export function CartDrawer() {
  const { cart, count, open, closeCart } = useCart();
  const settling = useCartSettling();
  const { totals, pending, discountError, blocked } = useCartSummary();
  const lines = cart?.lines ?? [];
  const hasLines = lines.length > 0;

  return (
    <Sheet open={open} onOpenChange={(next) => !next && closeCart()}>
      <SheetContent side="right" closeLabel="Close cart" className="bg-ivory">
        <SheetHeader className="flex-row items-baseline gap-2.5 border-b border-forest-900/10 py-4">
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription className="tabular-nums">
            {hasLines ? `${count} ${count === 1 ? "item" : "items"}` : "No items yet"}
          </SheetDescription>
        </SheetHeader>

        {settling && !hasLines ? (
          <div className="flex-1 space-y-4 p-5" aria-busy="true" aria-label="Loading your cart">
            {[0, 1].map((i) => (
              <div key={i} className="flex gap-3">
                <div className="size-16 animate-pulse rounded-xl bg-cream motion-reduce:animate-none" />
                <div className="flex-1 space-y-2 pt-0.5">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-cream motion-reduce:animate-none" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-cream motion-reduce:animate-none" />
                  <div className="h-8 w-24 animate-pulse rounded-full bg-cream motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>
        ) : !hasLines ? (
          <EmptyCart onNavigate={closeCart} className="flex-1 justify-center" />
        ) : (
          <>
            <ul
              data-lenis-prevent
              className="flex-1 divide-y divide-forest-900/10 overflow-y-auto overscroll-contain px-5"
              aria-label="Items in your cart"
            >
              {lines.map((line) => (
                <CartLineItem key={line.id} line={line} onNavigate={closeCart} />
              ))}
            </ul>

            <div className="border-t border-forest-900/10 bg-cream/60 px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-12px_24px_-18px_rgb(13_31_23/0.25)]">
              <DiscountCodeField totals={totals} discountError={discountError} className="mb-1 min-h-10" />
              {totals && <OrderTotals totals={totals} pending={pending} compact />}
              <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
                Total for online payment. Cash on Delivery and your PIN code are chosen at checkout.
              </p>
              {blocked && (
                <p className="mt-3 rounded-xl bg-destructive/8 px-3 py-2 text-sm text-destructive">
                  An item above isn’t available in that quantity. Update it to continue.
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <Link
                  href="/cart"
                  onClick={closeCart}
                  className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full border border-forest-900/20 px-5 text-sm font-semibold text-forest-900 transition-colors hover:border-sage hover:bg-sage"
                >
                  View cart
                </Link>
                <Link
                  href="/checkout"
                  onClick={(e) => {
                    if (blocked) e.preventDefault();
                    else closeCart();
                  }}
                  aria-disabled={blocked || undefined}
                  className={cn(
                    "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-forest-900 px-6 text-[0.9375rem] font-semibold text-ivory shadow-soft transition-colors duration-300 hover:bg-forest-800",
                    blocked && "pointer-events-none opacity-50",
                  )}
                >
                  <Lock aria-hidden className="size-4" />
                  Checkout
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
