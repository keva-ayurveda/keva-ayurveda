"use client";

import { ShoppingCart } from "lucide-react";
import { useCart } from "@store/storefront-kit/react";
import { cn } from "@/lib/cn";

/** Header cart button with a live item count. Opens the cart drawer. */
export function CartButton({ className }: { className?: string }) {
  const { count, openCart, open } = useCart();
  const label = count === 0 ? "Cart, empty" : `Cart, ${count} ${count === 1 ? "item" : "items"}`;
  return (
    <button
      type="button"
      onClick={openCart}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={cn(
        "relative grid size-11 cursor-pointer place-items-center rounded-full border border-forest-900/15 text-forest-900 transition-colors hover:border-sage hover:bg-sage-100",
        className,
      )}
    >
      <ShoppingCart aria-hidden className="size-5" strokeWidth={1.7} />
      {count > 0 && (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-forest-900 px-1 text-[11px] font-semibold tabular-nums leading-none text-ivory ring-2 ring-ivory"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}
