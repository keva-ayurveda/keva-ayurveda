/*
 * Pure catalogue helpers shared by server pages and client components (no data access here).
 * Money is integer paise, as everywhere in the engine.
 */

/**
 * Whether shelf prices already include GST. The engine's default (settings.tax.inclusive) is true and
 * Indian MRP pricing is tax-inclusive, but the anon catalogue cannot read `settings`, so the storefront
 * states it here. Set NEXT_PUBLIC_PRICES_INCLUDE_TAX=false only if the store switches to GST on top.
 */
export const PRICES_INCLUDE_TAX = process.env.NEXT_PUBLIC_PRICES_INCLUDE_TAX !== "false";

export const TAX_NOTE = PRICES_INCLUDE_TAX ? "Inclusive of all taxes" : "GST is added at checkout";

/**
 * What Keva calls each variant axis (option1..option3). The engine's `product_options` names are not
 * readable by the anon catalogue, so these follow the `health` catalogue profile.
 */
export const OPTION_LABELS = ["Pack size", "Variant", "Option"] as const;

/** Most of one variant a shopper can add in one go from the product page. */
export const MAX_QUANTITY = 10;

export type SortKey = "featured" | "price-asc" | "price-desc" | "newest";

export const SORTS: { key: SortKey; label: string }[] = [
  { key: "featured", label: "Featured" },
  { key: "price-asc", label: "Price: low to high" },
  { key: "price-desc", label: "Price: high to low" },
  { key: "newest", label: "Newest" },
];

export function parseSort(value: unknown): SortKey {
  return SORTS.some((s) => s.key === value) ? (value as SortKey) : "featured";
}

/** Paise to a display string, e.g. 94900 → "₹949" (same rounding as the kit's `inr`). */
export function formatInr(paise: number): string {
  return "₹" + Math.round(paise / 100).toLocaleString("en-IN");
}

export interface PriceView {
  price: string;
  /** MRP, only when it is above the selling price. */
  mrp: string | null;
  /** "Save ₹300 (23%)", only when there is an MRP. */
  saving: string | null;
  /** Spoken form for screen readers. */
  label: string;
}

export function priceView(priceAmount: number, compareAtAmount: number | null | undefined): PriceView {
  const price = formatInr(priceAmount);
  const hasMrp = !!compareAtAmount && compareAtAmount > priceAmount && priceAmount > 0;
  if (!hasMrp) return { price, mrp: null, saving: null, label: `Price ${price}` };
  const mrp = formatInr(compareAtAmount);
  const off = compareAtAmount - priceAmount;
  const pct = Math.round((off / compareAtAmount) * 100);
  const saving = `Save ${formatInr(off)}${pct >= 1 ? ` (${pct}%)` : ""}`;
  return { price, mrp, saving, label: `Price ${price}, MRP ${mrp}, you save ${formatInr(off)}` };
}
