"use client";

import { useEffect, useRef, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, CircleAlert, LoaderCircle, ShoppingCartPlus } from "lucide-react";
import { stockMessage } from "@store/storefront-kit";
import { useCart } from "@store/storefront-kit/react";
import type { CardVariant } from "@/lib/catalog";
import { formatInr } from "@/lib/catalog-view";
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
 * - Several variants (pack sizes): opens a small picker above the button; choosing one adds it.
 * - Nothing in stock (cached stock check, or the add call says so): a disabled "Sold out" button.
 */
export function QuickAddButton({
  title,
  variants,
  inStock,
}: {
  title: string;
  variants: CardVariant[];
  inStock: boolean;
}) {
  const { addItem, cart } = useCart();
  const [status, setStatus] = useState<Status>(inStock && variants.length > 0 ? "idle" : "soldout");
  const [message, setMessage] = useState("");
  /** What the live region says; only set by an add, so a card that renders sold out stays quiet. */
  const [announcement, setAnnouncement] = useState("");
  const [open, setOpen] = useState(false);
  /** Variants the add call reported sold out since the page loaded. */
  const [soldOutIds, setSoldOutIds] = useState<ReadonlySet<string>>(() => new Set());
  const [addingId, setAddingId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const buyable = (v: CardVariant) => v.inStock && !soldOutIds.has(v.id);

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

  /** Adds one unit. Returns false when it failed (the picker stays open to show why). */
  async function add(v: CardVariant): Promise<boolean> {
    setStatus("adding");
    setAddingId(v.id);
    try {
      await addItem(v.id, 1, { openDrawer: false, source: "quick_add" });
      flash("added", "Added to cart");
      return true;
    } catch (err) {
      if (errorCode(err) === "out_of_stock") {
        const nextSoldOut = new Set(soldOutIds).add(v.id);
        setSoldOutIds(nextSoldOut);
        const anyLeft = variants.some((x) => x.inStock && !nextSoldOut.has(x.id));
        if (!anyLeft) {
          if (timer.current) clearTimeout(timer.current);
          setStatus("soldout");
          setAnnouncement(`${title} is sold out`);
          setOpen(false);
          return false;
        }
      }
      flash("error", stockMessage(err, variants.length > 1 ? v.label : null) ?? FALLBACK_ERROR);
      return false;
    } finally {
      setAddingId(null);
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
        className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-sage px-1 text-[11px] font-bold tabular-nums leading-none text-forest-950 ring-2 ring-white motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-200"
      >
        {inCart > 99 ? "99+" : inCart}
      </span>
    ) : null;

  const buttonClass = cn(
    "relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition-[background-color,color,border-color,scale] duration-200 ease-out",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 active:scale-95",
    "disabled:cursor-not-allowed disabled:active:scale-100",
    soldOut
      ? "border border-dashed border-forest-900/25 bg-transparent text-ink-soft"
      : status === "added"
        ? "bg-forest-900 text-ivory"
        : status === "error" && !open
          ? "bg-white text-red-700 ring-1 ring-red-700/40"
          : "bg-white text-forest-900 ring-1 ring-forest-900/15 hover:bg-forest-900 hover:text-ivory hover:ring-forest-900 data-[popup-open]:bg-forest-900 data-[popup-open]:text-ivory data-[popup-open]:ring-forest-900",
  );

  const icon =
    status === "adding" ? (
      <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
    ) : status === "added" ? (
      <Check aria-hidden className="size-5" strokeWidth={2.2} />
    ) : status === "error" && !open ? (
      <CircleAlert aria-hidden className="size-5" strokeWidth={1.8} />
    ) : (
      <ShoppingCartPlus aria-hidden className="size-5" strokeWidth={1.8} />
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
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger aria-label={`Add ${title} to cart: choose an option${inCartLabel}`} title="Add to cart" className={buttonClass}>
            {icon}
            {badge}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side="top" align="end" sideOffset={10} collisionPadding={12} className="z-50">
              <Popover.Popup
                className={cn(
                  "w-[min(17rem,calc(100vw-1.5rem))] origin-[var(--transform-origin)] rounded-2xl border border-forest-900/10 bg-white p-2 text-forest-900 shadow-lift outline-none",
                  "transition-[opacity,scale] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
                  "motion-reduce:transition-none",
                )}
              >
                <div className="px-2.5 pb-2 pt-1.5">
                  <Popover.Title className="text-sm font-semibold">Choose an option</Popover.Title>
                  <Popover.Description className="line-clamp-1 text-xs text-ink-soft">{title}</Popover.Description>
                </div>
                <ul className="space-y-1">
                  {variants.map((v) => {
                    const can = buyable(v);
                    const busy = addingId === v.id;
                    return (
                      <li key={v.id}>
                        <button
                          type="button"
                          disabled={!can || addingId !== null}
                          aria-busy={busy}
                          onClick={async () => {
                            if (await add(v)) setOpen(false);
                          }}
                          className={cn(
                            "flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors duration-150",
                            "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gold-500",
                            can ? "hover:bg-sage-100" : "cursor-not-allowed text-ink-soft",
                            "disabled:cursor-not-allowed",
                          )}
                        >
                          <span className={cn("min-w-0 truncate font-medium", !can && "line-through decoration-forest-900/30")}>
                            {v.label}
                          </span>
                          <span className="flex shrink-0 items-center gap-2 tabular-nums">
                            {can ? (
                              <>
                                {v.compareAtAmount != null && v.compareAtAmount > v.priceAmount && (
                                  <s className="text-xs text-ink-soft">
                                    <span className="sr-only">MRP </span>
                                    {formatInr(v.compareAtAmount)}
                                  </s>
                                )}
                                <span className="font-semibold">{formatInr(v.priceAmount)}</span>
                              </>
                            ) : (
                              <span className="text-xs font-medium">Sold out</span>
                            )}
                            <span aria-hidden className="grid size-5 place-items-center">
                              {busy ? (
                                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
                              ) : can ? (
                                <ShoppingCartPlus className="size-4 text-gold-700" strokeWidth={1.8} />
                              ) : null}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {status === "error" && (
                  <p role="alert" className="mt-1 flex items-start gap-1.5 rounded-xl bg-red-50 px-2.5 py-2 text-xs text-red-700">
                    <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" strokeWidth={2} />
                    {message}
                  </p>
                )}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}

      {/* Visible confirmation above the button, so the card never changes height. */}
      {(status === "added" || (status === "error" && !open)) && (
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
