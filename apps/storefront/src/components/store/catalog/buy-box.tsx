"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle, Minus, Plus, ShoppingCartPlus } from "lucide-react";
import { getVariantStock, stockMessage } from "@store/storefront-kit";
import { useCart } from "@store/storefront-kit/react";
import { cn } from "@/lib/cn";
import { API_URL } from "@/lib/store";
import { MAX_QUANTITY, OPTION_LABELS, TAX_NOTE, formatInr } from "@/lib/catalog-view";
import { Price } from "./price";

export interface BuyVariant {
  id: string;
  priceAmount: number;
  compareAtAmount: number | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
}

type Axis = 0 | 1 | 2;
const AXES: Axis[] = [0, 1, 2];
const opt = (v: BuyVariant, a: Axis) => (a === 0 ? v.option1 : a === 1 ? v.option2 : v.option3);
const variantLabel = (v: BuyVariant) => AXES.map((a) => opt(v, a)).filter(Boolean).join(" / ");

type Status =
  | { kind: "idle" }
  | { kind: "adding" }
  | { kind: "added"; quantity: number; label: string }
  | { kind: "error"; message: string };

/**
 * Variant choice, quantity and Add to cart for the product page. Stock arrives with the page (cached
 * for about a minute) and is refreshed from the API on load, so the button reflects what can really
 * be bought; the cart API still has the final say and its stock errors are shown in place.
 */
export function BuyBox({
  title,
  variants,
  initialStock,
}: {
  title: string;
  variants: BuyVariant[];
  initialStock: Record<string, boolean> | null;
}) {
  const { addItem } = useCart();
  const uid = useId();
  const [stock, setStock] = useState(initialStock);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [quantity, setQuantity] = useState(1);

  const inStock = (v: BuyVariant) => (stock ? stock[v.id] === true : true);

  // Freshen stock once on load; a failure keeps what the page shipped with.
  useEffect(() => {
    const api = API_URL;
    if (!api) return;
    let live = true;
    void getVariantStock(api).then((fresh) => {
      if (live && fresh) setStock((s) => ({ ...s, ...fresh }));
    });
    return () => {
      live = false;
    };
  }, []);

  /** Axes worth a selector: more than one distinct value. Single-value axes are shown as a fact. */
  const axes = useMemo(
    () =>
      AXES.map((a) => ({
        axis: a,
        label: OPTION_LABELS[a],
        values: Array.from(new Set(variants.map((v) => opt(v, a)).filter((x): x is string => !!x))),
      })).filter((x) => x.values.length > 0),
    [variants],
  );

  /** Whether the option values name every variant uniquely; if not, the shopper picks a variant directly. */
  const structured = useMemo(() => {
    const used = AXES.filter((a) => variants.some((v) => opt(v, a)));
    const filled = variants.every((v) => used.every((a) => !!opt(v, a)));
    return filled && new Set(variants.map((v) => used.map((a) => opt(v, a)).join("\u0000"))).size === variants.length;
  }, [variants]);
  const flatLabel = (v: BuyVariant) => {
    const base = variantLabel(v) || "Standard";
    const twins = variants.filter((w) => (variantLabel(w) || "Standard") === base).length > 1;
    return twins ? `${base} · ${formatInr(v.priceAmount)}` : base;
  };

  const firstBuyable = variants.find((v) => (initialStock ? initialStock[v.id] === true : true)) ?? variants[0];
  const [selectedId, setSelectedId] = useState(firstBuyable?.id ?? null);
  const variant = variants.find((v) => v.id === selectedId) ?? null;

  const choose = (axis: Axis, value: string) => {
    if (!variant) return;
    const want = AXES.map((a) => (a === axis ? value : opt(variant, a)));
    const exact = variants.find((v) => AXES.every((a) => opt(v, a) === want[a]));
    const withValue = variants.filter((v) => opt(v, axis) === value);
    const next = exact ?? withValue.find(inStock) ?? withValue[0];
    if (next) setSelectedId(next.id);
    setStatus({ kind: "idle" });
  };

  /** A value is buyable if some variant with it (and the other current choices) is in stock. */
  const valueInStock = (axis: Axis, value: string) =>
    variants.some(
      (v) => opt(v, axis) === value && inStock(v) && AXES.every((a) => a === axis || !variant || opt(v, a) === opt(variant, a)),
    );

  const available = !!variant && inStock(variant);
  const clamp = (n: number) => Math.min(MAX_QUANTITY, Math.max(1, Math.round(n) || 1));

  async function add() {
    if (!variant || !available) return;
    setStatus({ kind: "adding" });
    const label = variantLabel(variant);
    try {
      // Opens the cart drawer (the kit default); the inline confirmation below stays for screen readers and after closing.
      await addItem(variant.id, quantity, { source: "pdp" });
      setStatus({ kind: "added", quantity, label });
    } catch (err) {
      const code = (err as { body?: { error?: string } })?.body?.error;
      if (code === "out_of_stock") setStock((s) => ({ ...s, [variant.id]: false }));
      setStatus({
        kind: "error",
        message:
          stockMessage(err, variants.length > 1 ? label : null) ??
          "We couldn't add this to your cart. Please check your connection and try again.",
      });
    }
  }

  if (!variant) {
    return (
      <p className="rounded-2xl bg-white/70 px-4 py-3 text-sm text-ink-soft">This product isn&rsquo;t available to order right now.</p>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Price amount={variant.priceAmount} compareAt={variant.compareAtAmount} size="lg" />
        <p className="mt-1.5 text-sm text-ink-soft">{TAX_NOTE}</p>
      </div>

      {structured || variants.length === 1
        ? axes.map(({ axis, label, values }) => {
            const current = opt(variant, axis);
            if (values.length === 1) {
              return (
                <p key={axis} className="text-sm text-forest-900">
                  <span className="font-medium">{label}:</span> {values[0]}
                </p>
              );
            }
            return (
              <fieldset key={axis}>
                <legend className="mb-3 text-sm text-forest-900">
                  <span className="font-medium">{label}:</span> {current}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {values.map((value) => (
                    <OptionPill
                      key={value}
                      name={`${uid}-axis-${axis}`}
                      label={value}
                      checked={current === value}
                      buyable={valueInStock(axis, value)}
                      onChange={() => choose(axis, value)}
                    />
                  ))}
                </div>
              </fieldset>
            );
          })
        : (
          // Options that don't tell the variants apart (an imported row with blanks): pick a variant directly.
          <fieldset>
            <legend className="mb-3 text-sm font-medium text-forest-900">Choose an option</legend>
            <div className="flex flex-wrap gap-2">
              {variants.map((v) => (
                <OptionPill
                  key={v.id}
                  name={`${uid}-variant`}
                  label={flatLabel(v)}
                  checked={v.id === variant.id}
                  buyable={inStock(v)}
                  onChange={() => {
                    setSelectedId(v.id);
                    setStatus({ kind: "idle" });
                  }}
                />
              ))}
            </div>
          </fieldset>
        )}

      <p className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden className={cn("size-2 rounded-full", available ? "bg-gold-500" : "bg-destructive")} />
        <span className={available ? "text-gold-700" : "text-destructive"}>{available ? "In stock" : "Out of stock"}</span>
      </p>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex items-center gap-2">
          <span id={`${uid}-qty`} className="sr-only">
            Quantity
          </span>
          <div
            role="group"
            aria-labelledby={`${uid}-qty`}
            className="inline-flex h-13 items-center rounded-full border border-forest-900/20 bg-white/80"
          >
            <button
              type="button"
              onClick={() => setQuantity((q) => clamp(q - 1))}
              disabled={quantity <= 1}
              aria-label="Decrease quantity"
              className="grid size-12 cursor-pointer place-items-center rounded-full text-forest-900 transition-colors hover:bg-sage-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus aria-hidden className="size-4" />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_QUANTITY}
              value={quantity}
              onChange={(e) => setQuantity(clamp(Number(e.target.value)))}
              aria-label="Quantity"
              className="w-10 appearance-none bg-transparent text-center text-base font-semibold tabular-nums text-forest-950 [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <button
              type="button"
              onClick={() => setQuantity((q) => clamp(q + 1))}
              disabled={quantity >= MAX_QUANTITY}
              aria-label="Increase quantity"
              className="grid size-12 cursor-pointer place-items-center rounded-full text-forest-900 transition-colors hover:bg-sage-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus aria-hidden className="size-4" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={add}
          disabled={!available || status.kind === "adding"}
          aria-describedby={`${uid}-status`}
          className="group inline-flex min-h-13 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-900 px-8 text-base font-semibold text-ivory shadow-[0_14px_30px_-14px_rgb(13_31_23/0.7)] transition-[background-color,translate] duration-300 hover:-translate-y-0.5 hover:bg-forest-800 disabled:cursor-not-allowed disabled:bg-forest-900/45 disabled:hover:translate-y-0 motion-reduce:hover:translate-y-0"
        >
          {status.kind === "adding" ? (
            <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />
          ) : (
            <ShoppingCartPlus aria-hidden className="size-5" strokeWidth={1.8} />
          )}
          {status.kind === "adding" ? "Adding…" : available ? "Add to cart" : "Out of stock"}
        </button>
      </div>

      <div id={`${uid}-status`} role="status" aria-live="polite">
        {status.kind === "added" && (
          <div className="flex flex-col gap-3 rounded-2xl border border-sage/70 bg-sage-100/70 p-4 sm:flex-row sm:items-center sm:justify-between [animation:doc-in_0.35s_var(--ease-premium)] motion-reduce:animate-none">
            <p className="flex items-start gap-2.5 text-sm text-forest-900">
              <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-700" />
              <span>
                Added {status.quantity} &times; {title}
                {status.label && variants.length > 1 ? ` (${status.label})` : ""} to your cart.
              </span>
            </p>
            <Link
              href="/cart"
              className="group inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-sage px-5 text-sm font-semibold text-forest-950 transition-colors hover:bg-mint"
            >
              View cart
              <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
            </Link>
          </div>
        )}
        {status.kind === "error" && (
          <p className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            {status.message}
          </p>
        )}
      </div>
    </div>
  );
}

/** One choice in an option group: a real radio (arrow keys, form semantics) drawn as a pill. */
function OptionPill({
  name,
  label,
  checked,
  buyable,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  buyable: boolean;
  onChange: () => void;
}) {
  return (
    <label className="relative cursor-pointer">
      <input type="radio" name={name} value={label} checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className={cn(
          "inline-flex min-h-11 min-w-14 items-center justify-center rounded-full border px-4 text-sm font-medium transition-colors duration-200",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold-500",
          "border-forest-900/20 bg-white/80 text-forest-900 hover:border-forest-900/50",
          "peer-checked:border-forest-900 peer-checked:bg-forest-900 peer-checked:text-ivory",
          !buyable && "text-forest-900/70 line-through decoration-forest-900/40",
        )}
      >
        {label}
        {!buyable && <span className="sr-only"> (out of stock)</span>}
      </span>
    </label>
  );
}
