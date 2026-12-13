import { inr, type CatalogProduct } from '@store/storefront-kit';

/**
 * The shop as one snapshot (every active product + published collections), the way the website's
 * `getShopData` builds it. Keva's catalogue is small, so one read backs Store, Home and search
 * filters, and each card knows its Rx flag, variants and stock for quick add.
 *
 * Pure mapping only; the fetching lives in queries.ts.
 */

export interface CardVariant {
  id: string;
  label: string;
  priceAmount: number;
  compareAtAmount: number | null;
  inStock: boolean;
}

export interface ShopProduct extends CatalogProduct {
  rxRequired: boolean;
  variants: CardVariant[];
  inStock: boolean;
  tags: string[];
  listedAt: string | null;
}

export interface ShopCollection {
  handle: string;
  title: string;
  merchandising: boolean;
  productHandles: string[];
}

export interface ShopData {
  products: ShopProduct[];
  collections: ShopCollection[];
}

/* eslint-disable @typescript-eslint/no-explicit-any -- PostgREST rows are untyped, as in the kit */

const MERCHANDISING = new Set(['featured', 'sale', 'new-arrivals']);
const blank = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function cardVariants(rows: any[], stock: Record<string, boolean> | null): CardVariant[] {
  const base = (v: any) => [v.option1, v.option2, v.option3].map(blank).filter(Boolean).join(' / ') || 'Standard';
  return rows.map((v) => {
    const label = base(v);
    const twins = rows.filter((w) => base(w) === label).length > 1;
    const priceAmount = Number(v.price_amount) || 0;
    return {
      id: v.id as string,
      label: twins ? `${label} · ${inr(priceAmount)}` : label,
      priceAmount,
      compareAtAmount: v.compare_at_amount == null ? null : Number(v.compare_at_amount),
      // No stock answer (API unreachable): let the add call decide.
      inStock: stock ? stock[v.id] === true : true,
    };
  });
}

export function buildShopData(input: {
  cards: CatalogProduct[];
  meta: any[];
  collections: any[];
  variants: any[];
  stock: Record<string, boolean> | null;
}): ShopData {
  const byProduct = new Map<string, any[]>();
  for (const v of input.variants) {
    const list = byProduct.get(v.product_id) ?? [];
    list.push(v);
    byProduct.set(v.product_id, list);
  }
  const meta = new Map<string, any>(input.meta.map((m) => [m.handle, m]));

  const collections: ShopCollection[] = input.collections.map((c) => ({
    handle: c.handle,
    title: c.title,
    merchandising: MERCHANDISING.has(c.handle),
    productHandles: ((c.collection_products ?? []) as any[])
      .filter((cp) => cp.products?.status === 'active')
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((cp) => cp.products.handle as string),
  }));

  const products: ShopProduct[] = input.cards.map((p) => {
    const m = meta.get(p.handle);
    const variants = cardVariants((p.id && byProduct.get(p.id)) || [], input.stock);
    return {
      ...p,
      rxRequired: !!m?.rx_required,
      variants,
      inStock: variants.length === 0 ? false : variants.some((v) => v.inStock),
      tags: Array.isArray(m?.tags) ? m.tags.filter((t: unknown): t is string => typeof t === 'string') : [],
      listedAt: m?.published_at ?? m?.created_at ?? null,
    };
  });

  // Featured first, in the featured collection's order; then newest.
  const featured = collections.find((c) => c.handle === 'featured')?.productHandles ?? [];
  const rank = new Map(featured.map((h, i) => [h, i]));
  products.sort((a, b) => {
    const ra = rank.get(a.handle) ?? Infinity;
    const rb = rank.get(b.handle) ?? Infinity;
    if (ra !== rb) return ra - rb;
    return (b.listedAt ?? '').localeCompare(a.listedAt ?? '') || a.title.localeCompare(b.title);
  });
  return { products, collections };
}

/** Collections worth a filter chip: holding at least one active product, categories before merchandising. */
export function filterCollections(data: ShopData): ShopCollection[] {
  const browsable = data.collections.filter((c) => c.productHandles.length > 0);
  return [...browsable.filter((c) => !c.merchandising), ...browsable.filter((c) => c.merchandising && c.handle !== 'featured')];
}

export function productsIn(data: ShopData, handle: string | null): ShopProduct[] {
  if (!handle) return data.products;
  const c = data.collections.find((x) => x.handle === handle);
  if (!c) return [];
  const byHandle = new Map(data.products.map((p) => [p.handle, p]));
  return c.productHandles.map((h) => byHandle.get(h)).filter((p): p is ShopProduct => !!p);
}

/** Badge for a card: Rx beats Sale (it changes what the shopper must do). */
export function cardBadge(p: ShopProduct): { label: string; tone: 'rx' | 'sale' | 'neutral' } | null {
  if (!p.inStock) return { label: 'Sold out', tone: 'neutral' };
  if (p.rxRequired) return { label: 'Rx', tone: 'rx' };
  if (p.onSale) return { label: 'Sale', tone: 'sale' };
  return null;
}
