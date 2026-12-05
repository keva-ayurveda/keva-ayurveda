import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { productImageAlt } from './seo';
import type {
  CatalogProduct,
  CollectionData,
  CollectionSummary,
  ProductDetail,
  ProductVariant,
  RatingSummary,
} from './types';

/**
 * Public catalogue reads, straight from Supabase with the publishable (anon) key. RLS restricts
 * the anon role to active/published rows, so this is safe in the browser and cheap on the server
 * (no cookies, so a route using it can still be statically cached).
 *
 * Every read degrades instead of throwing: a failed lookup returns empty/null so one broken query
 * never takes a whole page down, and ratings/sale flags are decoration that may silently drop.
 */

export interface CatalogConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /**
   * Handle of the merchandised collection that decides who wears the Sale badge. The badge keys off
   * collection membership, not `compare_at_amount`: nearly every product carries an MRP to strike
   * through, so a compare-at price marks list pricing, not a promotion. Default `sale`.
   */
  saleCollectionHandle?: string;
  /** Used only to repair image alt text (strips a leading brand from titles). */
  brandName?: string;
  /** Handles shown in nav and used as the fallback ordering if the collections table can't be read. */
  coreCollections?: string[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */

const PRODUCT_CARD_SELECT =
  'id,title,handle,variants(price_amount,compare_at_amount),product_media(storage_path,position)';
const VARIANT_FIELDS = 'id,sku,price_amount,compare_at_amount,option1,option2,option3,is_active,position';

/** Treat a whitespace-only text column as absent, so `??` fallbacks actually fire. */
const blankToNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

function mapProduct(p: any): CatalogProduct {
  const prices = (p.variants ?? []).map((v: any) => v.price_amount).filter((n: number) => n > 0);
  const compares = (p.variants ?? []).map((v: any) => v.compare_at_amount).filter((n: any) => !!n);
  const media = (p.product_media ?? []).slice().sort((a: any, b: any) => a.position - b.position);
  return {
    id: p.id ?? null,
    handle: p.handle,
    title: p.title,
    priceAmount: prices.length ? Math.min(...prices) : 0,
    compareAtAmount: compares.length ? Math.max(...compares) : null,
    imagePath: media[0]?.storage_path ?? null,
    updatedAt: p.updated_at ?? null,
  };
}

function mapVariants(rows: any[]): ProductVariant[] {
  return (rows ?? [])
    .filter((v) => v.is_active)
    .sort((a, b) => a.position - b.position)
    .map((v) => ({
      id: v.id,
      sku: v.sku,
      priceAmount: v.price_amount,
      compareAtAmount: v.compare_at_amount,
      option1: v.option1,
      option2: v.option2,
      option3: v.option3,
      position: v.position,
    }));
}

export function createCatalog(config: CatalogConfig) {
  const configured = !!config.supabaseUrl && !!config.supabaseAnonKey;
  const saleHandle = config.saleCollectionHandle ?? 'sale';
  const core = config.coreCollections ?? [];

  let client: SupabaseClient | null = null;
  const db = (): SupabaseClient =>
    (client ??= createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession: false } }));

  async function saleProductIds(): Promise<Set<string>> {
    if (!configured) return new Set();
    try {
      const { data, error } = await db()
        .from('collections')
        .select('collection_products(product_id)')
        .eq('handle', saleHandle)
        .maybeSingle();
      if (error || !data) return new Set();
      return new Set(
        ((data as any).collection_products ?? []).map((cp: any) => cp.product_id as string).filter(Boolean),
      );
    } catch {
      // A failed lookup means no badge rather than a badge on everything.
      return new Set();
    }
  }

  /** Star ratings for a batch of rows in one query against the pre-aggregated view. */
  async function withRatings(products: CatalogProduct[]): Promise<CatalogProduct[]> {
    const ids = products.map((p) => p.id).filter((id): id is string => !!id);
    if (!ids.length) return products;
    try {
      const { data, error } = await db().from('product_rating_summary').select('product_id,average,count').in('product_id', ids);
      if (error || !data?.length) return products;
      const byId = new Map<string, RatingSummary>(
        (data as any[]).map((r) => [r.product_id as string, { average: r.average, count: r.count }]),
      );
      return products.map((p) => {
        const s = p.id ? byId.get(p.id) : undefined;
        return s ? { ...p, ratingAverage: s.average, ratingCount: s.count } : p;
      });
    } catch {
      return products;
    }
  }

  /** Star ratings and the Sale flag: two batched lookups, neither allowed to fail the grid. */
  async function decorate(products: CatalogProduct[]): Promise<CatalogProduct[]> {
    const [rated, saleIds] = await Promise.all([withRatings(products), saleProductIds()]);
    if (!saleIds.size) return rated;
    return rated.map((p) => (p.id && saleIds.has(p.id) ? { ...p, onSale: true } : p));
  }

  async function getRatingSummary(productId: string | null): Promise<RatingSummary> {
    if (!productId || !configured) return { average: 0, count: 0 };
    try {
      const { data, error } = await db()
        .from('product_rating_summary')
        .select('average,count')
        .eq('product_id', productId)
        .maybeSingle();
      if (error || !data) return { average: 0, count: 0 };
      return { average: (data as any).average ?? 0, count: (data as any).count ?? 0 };
    } catch {
      return { average: 0, count: 0 };
    }
  }

  async function getFeaturedProducts(limit = 8): Promise<CatalogProduct[]> {
    if (!configured) return [];
    try {
      const { data, error } = await db().from('products').select(PRODUCT_CARD_SELECT).eq('status', 'active').limit(limit);
      if (error || !data?.length) return [];
      return decorate(data.map(mapProduct));
    } catch {
      return [];
    }
  }

  /** Every published collection, in merchandised order. Backs the collections hub and the sitemap. */
  async function listCollections(): Promise<CollectionSummary[]> {
    const fallback = core.map((handle) => ({ handle, title: handle, description: null }));
    if (!configured) return fallback;
    try {
      const { data, error } = await db()
        .from('collections')
        .select('handle,title,description,position,published_at')
        .not('published_at', 'is', null)
        .order('position', { ascending: true })
        .order('title', { ascending: true });
      if (error || !data?.length) return fallback;
      return (data as any[]).map((c) => ({
        handle: c.handle,
        title: c.title,
        description: blankToNull(c.description),
      }));
    } catch {
      return fallback;
    }
  }

  async function getCollectionProducts(handle: string): Promise<CollectionData | null> {
    if (!configured) return null;
    try {
      const { data, error } = await db()
        .from('collections')
        .select(
          'title,description,seo_title,seo_description,collection_products(products(id,title,handle,status,updated_at,variants(price_amount,compare_at_amount),product_media(storage_path,position)))',
        )
        .eq('handle', handle)
        .maybeSingle();
      if (error || !data) return null;
      const products = ((data as any).collection_products ?? [])
        .map((cp: any) => cp.products)
        .filter((p: any) => p && p.status === 'active')
        .map(mapProduct);
      return {
        title: (data as any).title,
        description: blankToNull((data as any).description),
        // Blank-to-null: consumers fall back with `seoTitle ?? …`, and `??` passes an empty string
        // straight through, which would render an empty <title>.
        seoTitle: blankToNull((data as any).seo_title),
        seoDescription: blankToNull((data as any).seo_description),
        products: await decorate(products),
      };
    } catch {
      return null;
    }
  }

  async function searchProducts(query: string, limit = 24): Promise<CatalogProduct[]> {
    const q = query.trim();
    if (!q || !configured) return [];
    // Characters that are structure in a PostgREST `or(...)` filter.
    const safe = q.replace(/[%,()]/g, ' ').trim();
    if (!safe) return [];
    try {
      const pattern = `%${safe}%`;
      const { data, error } = await db()
        .from('products')
        .select(PRODUCT_CARD_SELECT)
        .eq('status', 'active')
        .or(`title.ilike.${pattern},handle.ilike.${pattern},product_type.ilike.${pattern},category.ilike.${pattern}`)
        .limit(limit);
      if (error || !data?.length) return [];
      return decorate(data.map(mapProduct));
    } catch {
      return [];
    }
  }

  /** Just the buyable variants for one product, for a card's quick-add control (runs in the browser). */
  async function getQuickAddVariants(handle: string): Promise<ProductVariant[]> {
    if (!configured) return [];
    try {
      const { data, error } = await db()
        .from('products')
        .select(`variants(${VARIANT_FIELDS})`)
        .eq('handle', handle)
        .eq('status', 'active')
        .maybeSingle();
      if (error || !data) return [];
      return mapVariants((data as any).variants ?? []);
    } catch {
      return [];
    }
  }

  async function getProduct(handle: string): Promise<ProductDetail | null> {
    if (!configured) return null;
    try {
      const { data, error } = await db()
        .from('products')
        .select(
          `id,title,handle,description,product_type,tags,variants(${VARIANT_FIELDS}),product_media(storage_path,alt,color,position)`,
        )
        .eq('handle', handle)
        .eq('status', 'active')
        .maybeSingle();
      if (error || !data) return null;
      const d = data as any;
      // Catalogue titles are hand-typed and some carry stray spaces, which then leak into
      // structured data, alt text and variant names as double spaces.
      const title = typeof d.title === 'string' ? d.title.replace(/\s+/g, ' ').trim() : d.title;
      return {
        id: d.id,
        handle: d.handle,
        title,
        description: d.description,
        productType: d.product_type,
        tags: d.tags ?? [],
        onSale: (await saleProductIds()).has(d.id),
        variants: mapVariants(d.variants ?? []),
        // Alt text is repaired once, here, so the gallery, Open Graph tags and structured data all
        // get a real description even where the admin left a filename or nothing.
        media: ((d.product_media ?? []) as any[])
          .sort((a, b) => a.position - b.position)
          .map((m, i, all) => ({
            storagePath: m.storage_path,
            alt: productImageAlt(m.alt, title, m.color, i, all.length, config.brandName),
            color: m.color ?? null,
          })),
      };
    } catch {
      return null;
    }
  }

  /** Every active product handle, for static params and the sitemap. */
  async function listProductHandles(): Promise<string[]> {
    if (!configured) return [];
    try {
      const { data, error } = await db().from('products').select('handle').eq('status', 'active');
      if (error || !data) return [];
      return data.map((row) => (row as { handle: string }).handle).filter(Boolean);
    } catch {
      return [];
    }
  }

  return {
    /** The Supabase client, for the few reads the kit does not cover. */
    db,
    configured,
    getFeaturedProducts,
    listCollections,
    getCollectionProducts,
    searchProducts,
    getQuickAddVariants,
    getProduct,
    getRatingSummary,
    listProductHandles,
  };
}

export type Catalog = ReturnType<typeof createCatalog>;
