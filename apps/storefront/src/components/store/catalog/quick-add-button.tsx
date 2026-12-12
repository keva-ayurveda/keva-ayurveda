"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, CircleAlert, LoaderCircle, ShoppingCartPlus } from "lucide-react";
import { stockMessage } from "@store/storefront-kit";
import { useCart } from "@store/storefront-kit/react";
import type { CardVariant } from "@/lib/catalog";
import { cn } from "@/lib/cn";

type Status = "idle" | "adding" | "added" | "error" | "soldout";

/** How long the "added" / error state shows before the button resets. */
const FEEDBACK_MS = 2200;
const FALLBACK_ERROR = "Couldn’t add to cart. Try again.";

const errorCode = (err: unknown) => (err as { body?: { error?: string } })?.body?.error;

/**
 * The cart button on a product card. It sits above the card's stretched title link (z-20), so it is
 * its own tab stop and click target. Adds never open the cart drawer: the header count, a short
 * "Added to cart" bubble and a live-region announcement confirm it while the grid stays in view.
 *
 * - One variant: adds a unit straight away.
 * - Several variants (pack sizes): opens the product page, where the shopper picks one with its
 *   details and photos in view, rather than choosing from a bare list on the card.
 * - Nothing in stock (cached stock check, or the add call says so): a disabled "Sold out" button.
 */
export function QuickAddButton({
  title,
  href,
  variants,
  inStock,
}: {
  title: string;
  /** The product page, for products with several options. */
  href: string;
  variants: CardVariant[];
  inStock: boolean;
}) {
  const { addItem, cart } = useCart();
  const [status, setStatus] = useState<Status>(inStock && variants.length > 0 ? "idle" : "soldout");
  const [message, setMessage] = useState("");
  /** What the live region says; only set by an add, so a card that renders sold out stays quiet. */
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const flash = (next: "added" | "error", text: string) => {
    setStatus(next);
    setMessage(text);
    setAnnouncement(next === "added" ? `${title} added to cart` : text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setStatus((s) => (s === "soldout" ? s : "idle"));
      setAnnouncement("");
    }, FEEDBACK_MS);
  };

  async function add(v: CardVariant) {
    setStatus("adding");
    try {
      await addItem(v.id, 1, { openDrawer: false, source: "quick_add" });
      flash("added", "Added to cart");
    } catch (err) {
      if (errorCode(err) === "out_of_stock") {
        if (timer.current) clearTimeout(timer.current);
        setStatus("soldout");
        setAnnouncement(`${title} is sold out`);
        return;
      }
      flash("error", stockMessage(err, null) ?? FALLBACK_ERROR);
    }
  }

  const soldOut = status === "soldout";
  const single = variants.length === 1 ? variants[0]! : null;

  /** Units of this product already in the cart (any variant), shown as a badge that goes up with each add. */
  const ids = new Set(variants.map((v) => v.id));
  const inCart = (cart?.lines ?? []).reduce((n, l) => (ids.has(l.variantId) ? n + l.quantity : n), 0);
  const inCartLabel = inCart > 0 ? `, ${inCart} in cart` : "";
  const badge =
    inCart > 0 ? (
      <span
        key={inCart}
        aria-hidden
        className="absolute -right-1 -top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-sage px-1 text-[10px] font-bold tabular-nums leading-none text-forest-950 ring-2 ring-white motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-200"
      >
        {inCart > 99 ? "99+" : inCart}
      </span>
    ) : null;

  const buttonClass = cn(
    "relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full transition-[background-color,color,box-shadow,scale] duration-200 ease-out",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 active:scale-95",
    "disabled:cursor-not-allowed disabled:active:scale-100",
    soldOut
      ? "border border-dashed border-forest-900/25 bg-transparent text-ink-soft"
      : status === "added"
        ? "bg-forest-900 text-ivory"
        : status === "error"
          ? "bg-white text-red-700 ring-1 ring-red-700/40"
          : "bg-white text-forest-900 ring-1 ring-forest-900/15 hover:bg-forest-900 hover:text-ivory hover:ring-forest-900",
  );

  const icon =
    status === "adding" ? (
      <LoaderCircle aria-hidden className="size-4.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
    ) : status === "added" ? (
      <Check aria-hidden className="size-4.5" strokeWidth={2.2} />
    ) : status === "error" ? (
      <CircleAlert aria-hidden className="size-4.5" strokeWidth={1.8} />
    ) : (
      <ShoppingCartPlus aria-hidden className="size-4.5" strokeWidth={1.8} />
    );

  return (
    <div className="relative z-20 shrink-0">
      {soldOut ? (
        <button type="button" disabled aria-label={`${title} is sold out${inCartLabel}`} title="Sold out" className={buttonClass}>
          {icon}
          {badge}
        </button>
      ) : single ? (
        <button
          type="button"
          onClick={() => status !== "adding" && void add(single)}
          aria-label={`Add ${title} to cart${inCartLabel}`}
          aria-busy={status === "adding"}
          title="Add to cart"
          className={buttonClass}
        >
          {icon}
          {badge}
        </button>
      ) : (
        <Link href={href} aria-label={`Choose an option for ${title}${inCartLabel}`} title="Choose an option" className={buttonClass}>
          {icon}
          {badge}
        </Link>
      )}

      {/* Visible confirmation above the button, so the card never changes height. */}
      {(status === "added" || status === "error") && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute bottom-full right-0 mb-2 w-max max-w-48 rounded-full px-3 py-1 text-xs font-medium shadow-soft",
            "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1",
            status === "added" ? "bg-forest-900 text-ivory" : "bg-white text-red-700 ring-1 ring-red-700/30",
          )}
        >
          {message}
        </span>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
