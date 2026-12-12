"use client";

import Link from "next/link";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { stockMessage, type CartLine } from "@store/storefront-kit";
import { useCart } from "@store/storefront-kit/react";
import { cn } from "@/lib/cn";
import { formatInr } from "./money";
import { ProductThumb } from "./product-thumb";
import { QuantityStepper } from "./quantity-stepper";

/** The API caps a line at 20 units. */
const LINE_MAX = 20;

/** One cart line: image, title, option, unit price, stepper, remove, and any stock problem. */
export function CartLineItem({
  line,
  variant = "drawer",
  onNavigate,
}: {
  line: CartLine;
  variant?: "drawer" | "page";
  /** Called when the shopper follows the product link (the drawer closes itself). */
  onNavigate?: () => void;
}) {
  const { updateItem, removeItem } = useCart();
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const page = variant === "page";
  const href = `/products/${line.productHandle}`;
  const max = Math.max(1, Math.min(LINE_MAX, line.available || LINE_MAX));

  async function change(next: number) {
    setError("");
    try {
      await updateItem(line.id, next);
    } catch (err) {
      setError(stockMessage(err, line.variantTitle) ?? "We couldn’t update the quantity. Please try again.");
    }
  }

  async function remove() {
    setError("");
    setRemoving(true);
    try {
      await removeItem(line.id);
    } catch {
      setRemoving(false);
      setError("We couldn’t remove this item. Please try again.");
    }
  }

  const stockProblem = !line.inStock
    ? line.available > 0
      ? `Only ${line.available} left. Please lower the quantity to continue.`
      : "Out of stock. Please remove it to continue."
    : "";

  const onSale = !!line.compareAtAmount && line.compareAtAmount > line.unitPriceAmount;
  const optionLabel = `${line.productTitle}${line.variantTitle ? `, ${line.variantTitle}` : ""}`;
  const messages = (
    <>
      {/* A failed change is announced; a standing stock problem is just shown, not shouted on load. */}
      <p role="alert" className={cn("rounded-xl bg-destructive/8 px-3 py-2 text-sm text-destructive", !error && "hidden")}>
        {error}
      </p>
      {!error && stockProblem && (
        <p className="rounded-xl bg-destructive/8 px-3 py-2 text-sm text-destructive">{stockProblem}</p>
      )}
    </>
  );

  if (!page) {
    // The drawer: one tight row per item. The unit price only shows when it differs from the line
    // total (more than one unit); remove is an icon button beside the stepper.
    return (
      <li className={cn("flex gap-3 py-3.5", removing && "opacity-50 transition-opacity")}>
        <Link href={href} onClick={onNavigate} tabIndex={-1} aria-hidden className="shrink-0">
          <ProductThumb path={line.imagePath} alt="" sizes="64px" className="size-16 rounded-xl" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link
                href={href}
                onClick={onNavigate}
                className="line-clamp-2 text-sm font-medium leading-snug text-forest-950 hover:text-gold-700"
              >
                {line.productTitle}
              </Link>
              {(line.variantTitle || line.quantity > 1) && (
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-ink-soft">
                  {line.variantTitle && <span>{line.variantTitle}</span>}
                  {line.quantity > 1 && (
                    <span className="tabular-nums">
                      <span className="sr-only">Price: </span>
                      {formatInr(line.unitPriceAmount)} each
                    </span>
                  )}
                </p>
              )}
            </div>
            <p className="shrink-0 text-right text-sm leading-snug">
              <span className="sr-only">Line total: </span>
              <span className="block font-semibold tabular-nums text-forest-950">{formatInr(line.lineTotal)}</span>
              {onSale && (
                <s className="block text-xs tabular-nums text-ink-soft/80">
                  <span className="sr-only">was </span>
                  {formatInr(line.compareAtAmount! * line.quantity)}
                </s>
              )}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <QuantityStepper
              value={line.quantity}
              max={max}
              label={`Quantity of ${optionLabel}`}
              onChange={(n) => void change(n)}
              disabled={removing}
              size="xs"
            />
            <button
              type="button"
              onClick={() => void remove()}
              disabled={removing}
              aria-label={`Remove ${optionLabel}`}
              title="Remove"
              className="-mr-1.5 grid size-9 cursor-pointer place-items-center rounded-full text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-wait disabled:opacity-60"
            >
              <Trash2 aria-hidden className="size-4" />
            </button>
          </div>
          {messages}
        </div>
      </li>
    );
  }

  return (
    <li className={cn("flex gap-4 py-5", removing && "opacity-50 transition-opacity")}>
      <Link href={href} onClick={onNavigate} tabIndex={-1} aria-hidden className="shrink-0">
        <ProductThumb path={line.imagePath} alt="" className="size-24 sm:size-28" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={href}
              onClick={onNavigate}
              className="line-clamp-2 font-display text-lg font-medium leading-snug text-forest-950 hover:text-gold-700"
            >
              {line.productTitle}
            </Link>
            {line.variantTitle && <p className="mt-0.5 text-sm text-ink-soft">{line.variantTitle}</p>}
            <p className="mt-1 text-sm text-ink-soft">
              <span className="sr-only">Price: </span>
              <span className="tabular-nums text-forest-900">{formatInr(line.unitPriceAmount)}</span>
              {onSale ? (
                <>
                  {" "}
                  <span className="sr-only">, was </span>
                  <s className="tabular-nums text-ink-soft/80">{formatInr(line.compareAtAmount!)}</s>
                </>
              ) : null}
              <span className="text-ink-soft"> each</span>
            </p>
          </div>
          <p className="shrink-0 text-right font-semibold tabular-nums text-forest-950">
            <span className="sr-only">Line total: </span>
            {formatInr(line.lineTotal)}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <QuantityStepper
            value={line.quantity}
            max={max}
            label={`Quantity of ${optionLabel}`}
            onChange={(n) => void change(n)}
            disabled={removing}
            size="md"
          />
          <button
            type="button"
            onClick={() => void remove()}
            disabled={removing}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-wait disabled:opacity-60"
          >
            <Trash2 aria-hidden className="size-4" />
            Remove<span className="sr-only"> {line.productTitle}</span>
          </button>
        </div>
        {messages}
      </div>
    </li>
  );
}
