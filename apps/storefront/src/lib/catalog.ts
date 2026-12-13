import { cacheLife, cacheTag } from "next/cache";
import { getVariantStock, type CatalogProduct, type ProductDetail, type RatingSummary } from "@store/storefront-kit";
import { CATALOG_TAG, productTag } from "@store/storefront-kit/next";
import { storeApi, STORE_ENABLED } from "@/lib/store";
import { catalog } from "@/lib/catalog-source";
import { formatInr, type SortKey } from "@/lib/catalog-view";

/*
 * The shop's catalogue reads, server-side only.
 *
 * Caching: `'use cache'` with `cacheLife('minutes')` (revalidate 60s, the kit's
 * CATALOG_MAX_STALE_SECONDS backstop; expire 1h, so results join the prerendered shell) and the kit's
 * tag names, so the API's purge hook (POST /api/revalidate with tag `catalog`) can drop them on an
 * admin write once that route exists. `unstable_cache` (the kit's next/cache.ts) still works under
 * cacheComponents, but its entries sit outside the static shell and per-link prefetch, and it would
 * not cover the extra reads below (rx flag, collection membership, stock).
 *
 * Every read degrades to empty/null instead of throwing, like the kit: a Supabase hiccup costs a
 * section, not the page.
 */

/** Collections that merchandise rather than categorise; used last when picking a product's "home" collection. */
const MERCHANDISING = new Set(["featured", "sale", "new-arrivals"]);
const FEATURED_HANDLE = "featured";

export interface ShopProduct extends CatalogProduct {
  imageUrl: string | null;
  rxRequired: boolean;
  /** When it went on sale in the shop (published_at, else created_at), for "Newest". */
  listedAt: string | null;
  /** Active variants in position order, for the card's add-to-cart button (one adds straight away; several open a picker). */
  variants: CardVariant[];
  /** Any active variant can be bought. True when stock couldn't be checked (the add call re-checks). */
  inStock: boolean;
  /** Product tags from admin, e.g. `demo` for the sample products shelf. */
  tags: string[];
}

export interface CardVariant {
  id: string;
  /** Option values joined ("200 ml"), "Standard" when blank, plus the price when two labels would match. */
  label: string;
  priceAmount: number;
  compareAtAmount: number | null;
  /** From the cached stock check; true when it couldn't be read. */
  inStock: boolean;
}

export interface ShopCollection {
  handle: string;
  title: string;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** The collection's image from admin, when one is set. */
  imageUrl: string | null;
  /** Featured, New Arrivals, Sale: collections that merchandise rather than group products by kind. */
  merchandising: boolean;
  /** Active member products, in merchandised order. */
  productHandles: string[];
}

export interface ShopData {
  /** Every active product, featured first (in the featured collection's order), then newest. */
  products: ShopProduct[];
  collections: ShopCollection[];
}

const EMPTY: ShopData = { products: [], collections: [] };
const blank = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/* eslint-disable @typescript-eslint/no-explicit-any -- PostgREST rows are untyped here, as in the kit */

/** All active products and published collections: backs /shop, /collections/[handle], related products and the home teaser. */
export async function getShopData(): Promise<ShopData> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);
  if (!STORE_ENABLED) return EMPTY;
  try {
    const db = catalog.db();
    const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() ?? "";
    const [cards, meta, cols, vars, stock] = await Promise.all([
      // The kit's card mapping (lowest price, MRP, first image) plus ratings and the Sale flag.
      catalog.getFeaturedProducts(500),
      db.from("products").select("handle,created_at,published_at,rx_required,tags").eq("status", "active"),
      db
        .from("collections")
        .select("handle,title,description,image_path,seo_title,seo_description,position,collection_products(position,products(handle,status))")
        .not("published_at", "is", null)
        .order("position", { ascending: true })
        .order("title", { ascending: true }),
      // Active variants of active products (RLS), for the cards' add-to-cart button.
      db
        .from("variants")
        .select("id,product_id,position,option1,option2,option3,price_amount,compare_at_amount")
        .eq("is_active", true)
        .order("position", { ascending: true }),
      // In-stock booleans only (never counts). Cached with the rest for a minute; adding re-checks.
      apiUrl ? getVariantStock(apiUrl, { signal: AbortSignal.timeout(4000) }).catch(() => null) : Promise.resolve(null),
    ]);
    const variantsByProduct = new Map<string, any[]>();
    for (const v of (vars.data as any[]) ?? []) {
      const list = variantsByProduct.get(v.product_id) ?? [];
      list.push(v);
      variantsByProduct.set(v.product_id, list);
    }

    const metaByHandle = new Map<string, any>(((meta.data as any[]) ?? []).map((m) => [m.handle, m]));
    const collections: ShopCollection[] = ((cols.data as any[]) ?? []).map((c) => ({
      handle: c.handle,
      title: c.title,
      description: blank(c.description),
      seoTitle: blank(c.seo_title),
      seoDescription: blank(c.seo_description),
      imageUrl: storeApi.mediaUrl(blank(c.image_path)),
      merchandising: MERCHANDISING.has(c.handle),
      productHandles: ((c.collection_products ?? []) as any[])
        .filter((cp) => cp.products?.status === "active")
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
        .map((cp) => cp.products.handle as string),
    }));

    const products: ShopProduct[] = cards.map((p) => {
      const m = metaByHandle.get(p.handle);
      const variants = cardVariants((p.id && variantsByProduct.get(p.id)) || [], stock);
      return {
        ...p,
        imageUrl: storeApi.mediaUrl(p.imagePath),
        rxRequired: !!m?.rx_required,
        listedAt: m?.published_at ?? m?.created_at ?? null,
        variants,
        inStock: variants.some((v) => v.inStock),
        tags: Array.isArray(m?.tags) ? (m.tags as unknown[]).filter((t): t is string => typeof t === "string") : [],
      };
    });

    const featured = collections.find((c) => c.handle === FEATURED_HANDLE)?.productHandles ?? [];
    const rank = new Map(featured.map((h, i) => [h, i]));
    products.sort((a, b) => {
      const ra = rank.get(a.handle) ?? Infinity;
      const rb = rank.get(b.handle) ?? Infinity;
      if (ra !== rb) return ra - rb;
      return newestFirst(a, b);
    });

    return { products, collections };
  } catch {
    return EMPTY;
  }
}

function cardVariants(rows: any[], stock: Record<string, boolean> | null): CardVariant[] {
  const base = (v: any) => [v.option1, v.option2, v.option3].map(blank).filter(Boolean).join(" / ") || "Standard";
  return rows.map((v) => {
    const label = base(v);
    const twins = rows.filter((w) => base(w) === label).length > 1;
    const priceAmount = Number(v.price_amount) || 0;
    return {
      id: v.id as string,
      label: twins ? `${label} · ${formatInr(priceAmount)}` : label,
      priceAmount,
      compareAtAmount: v.compare_at_amount == null ? null : Number(v.compare_at_amount),
      inStock: stock ? stock[v.id] === true : true,
    };
  });
}

function newestFirst(a: ShopProduct, b: ShopProduct): number {
  return (b.listedAt ?? "").localeCompare(a.listedAt ?? "") || a.title.localeCompare(b.title);
}

/** Products in the given order. `featured` keeps getShopData's merchandised order. */
export function sortProducts(products: ShopProduct[], sort: SortKey): ShopProduct[] {
  const list = products.slice();
  if (sort === "price-asc") list.sort((a, b) => a.priceAmount - b.priceAmount || a.title.localeCompare(b.title));
  if (sort === "price-desc") list.sort((a, b) => b.priceAmount - a.priceAmount || a.title.localeCompare(b.title));
  if (sort === "newest") list.sort(newestFirst);
  return list;
}

/** Collections worth a filter chip: published and holding at least one active product. */
export function browsableCollections(data: ShopData): ShopCollection[] {
  return data.collections.filter((c) => c.productHandles.length > 0);
}

/**
 * The "Shop by category" cards on /shop: published collections that group products by kind (Hair Care,
 * Joint Care...). Until any of those are published, the merchandising ones (Featured, New Arrivals, Sale)
 * stand in so the section isn't empty.
 */
export function shopCategories(data: ShopData, limit = Infinity): ShopCollection[] {
  const browsable = browsableCollections(data);
  const kinds = browsable.filter((c) => !c.merchandising);
  return (kinds.length ? kinds : browsable).slice(0, limit);
}

export function productsIn(data: ShopData, collection: ShopCollection): ShopProduct[] {
  const byHandle = new Map(data.products.map((p) => [p.handle, p]));
  return collection.productHandles.map((h) => byHandle.get(h)).filter((p): p is ShopProduct => !!p);
}

/** Active products in the published collection with this handle; empty when it isn't published or doesn't exist. */
export function productsInHandle(data: ShopData, handle: string): ShopProduct[] {
  const collection = data.collections.find((c) => c.handle === handle);
  return collection ? productsIn(data, collection) : [];
}

/** Active products carrying this tag, in the shop's merchandised order. */
export function productsTagged(data: ShopData, tag: string): ShopProduct[] {
  return data.products.filter((p) => p.tags.includes(tag));
}

/**
 * The top row of the /shop landing. The published Featured collection when it has products (`curated`);
 * otherwise one product from each category in turn, so the row shows the range rather than whatever was
 * added last.
 */
export function shopPicks(data: ShopData, limit = 10): { products: ShopProduct[]; curated: boolean } {
  const featured = productsInHandle(data, FEATURED_HANDLE);
  if (featured.length) return { products: featured.slice(0, limit), curated: true };

  const shelves = shopCategories(data).map((c) => productsIn(data, c));
  const picked = new Map<string, ShopProduct>();
  for (let round = 0; picked.size < limit && shelves.some((s) => s.length > round); round++) {
    for (const shelf of shelves) {
      const p = shelf[round];
      if (p && !picked.has(p.handle)) picked.set(p.handle, p);
      if (picked.size >= limit) break;
    }
  }
  return { products: [...picked.values()], curated: false };
}

export interface CollectionPage {
  collection: ShopCollection;
  products: ShopProduct[];
  others: ShopCollection[];
}

export async function getCollectionPage(handle: string): Promise<CollectionPage | null> {
  const data = await getShopData();
  const collection = data.collections.find((c) => c.handle === handle);
  if (!collection) return null;
  return {
    collection,
    products: productsIn(data, collection),
    others: browsableCollections(data).filter((c) => c.handle !== handle),
  };
}

/** Home teaser: the `featured` collection, or the first active products when it is empty. */
export async function getFeaturedShopProducts(limit = 4): Promise<ShopProduct[]> {
  const data = await getShopData();
  const featured = data.collections.find((c) => c.handle === FEATURED_HANDLE);
  const picked = featured ? productsIn(data, featured) : [];
  return (picked.length ? picked : data.products).slice(0, limit);
}

export interface ProductPage {
  product: ProductDetail;
  rxRequired: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Published collections holding this product, category-like ones first. */
  collections: { handle: string; title: string }[];
  /** variantId → can be bought; null when the API could not be reached (treat as available). */
  stock: Record<string, boolean> | null;
  rating: RatingSummary;
  images: { url: string; alt: string }[];
}

export async function getProductPage(handle: string): Promise<ProductPage | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG, productTag(handle));
  if (!STORE_ENABLED) return null;
  const product = await catalog.getProduct(handle);
  if (!product) return null;

  const db = catalog.db();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() ?? "";
  const [extras, memberships, allStock, rating] = await Promise.all([
    // Fields the kit's getProduct does not select.
    db.from("products").select("rx_required,seo_title,seo_description").eq("id", product.id).maybeSingle(),
    db.from("collection_products").select("collections(handle,title,position,published_at)").eq("product_id", product.id),
    // Booleans only; the timeout keeps a down API from stalling a prerender.
    apiUrl ? getVariantStock(apiUrl, { signal: AbortSignal.timeout(4000) }) : Promise.resolve(null),
    catalog.getRatingSummary(product.id),
  ]);

  const x = (extras.data ?? {}) as any;
  const collections = (((memberships.data as any[]) ?? []).map((m) => m.collections).filter((c) => c && c.published_at) as any[])
    .sort(
      (a, b) =>
        Number(MERCHANDISING.has(a.handle)) - Number(MERCHANDISING.has(b.handle)) ||
        (a.position ?? 0) - (b.position ?? 0) ||
        String(a.title).localeCompare(String(b.title)),
    )
    .map((c) => ({ handle: c.handle as string, title: c.title as string }));

  const ids = new Set(product.variants.map((v) => v.id));
  const stock = allStock ? Object.fromEntries(Object.entries(allStock).filter(([id]) => ids.has(id))) : null;

  // Absolute, deduplicated image URLs (alt text is already repaired by the kit).
  const images: { url: string; alt: string }[] = [];
  for (const m of product.media) {
    const url = storeApi.mediaUrl(m.storagePath);
    if (url && !images.some((i) => i.url === url)) images.push({ url, alt: m.alt ?? product.title });
  }

  return {
    product,
    rxRequired: !!x.rx_required,
    seoTitle: blank(x.seo_title),
    seoDescription: blank(x.seo_description),
    collections,
    stock,
    rating,
    images,
  };
}

/** Up to `limit` other products: the product's own collections first, topped up from the whole shop. */
export async function getRelatedProducts(handle: string, collectionHandles: string[], limit = 4): Promise<ShopProduct[]> {
  const data = await getShopData();
  const out: ShopProduct[] = [];
  const taken = new Set([handle]);
  const add = (p: ShopProduct) => {
    if (out.length < limit && !taken.has(p.handle)) {
      taken.add(p.handle);
      out.push(p);
    }
  };
  for (const ch of collectionHandles) {
    const c = data.collections.find((x) => x.handle === ch);
    if (c) productsIn(data, c).forEach(add);
  }
  data.products.forEach(add);
  return out;
}

/*
 * generateStaticParams sources. Cache Components refuses an empty list at build, so with the shop off
 * (or an empty catalogue) they return one placeholder that the page turns into a 404.
 */
export const PLACEHOLDER_HANDLE = "__none__";

export async function productParams(): Promise<{ handle: string }[]> {
  const handles = STORE_ENABLED ? await catalog.listProductHandles() : [];
  return (handles.length ? handles : [PLACEHOLDER_HANDLE]).map((handle) => ({ handle }));
}

export async function collectionParams(): Promise<{ handle: string }[]> {
  const handles = STORE_ENABLED ? (await catalog.listCollections()).map((c) => c.handle) : [];
  return (handles.length ? handles : [PLACEHOLDER_HANDLE]).map((handle) => ({ handle }));
}

