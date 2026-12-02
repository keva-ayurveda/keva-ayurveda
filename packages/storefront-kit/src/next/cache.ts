import { unstable_cache } from 'next/cache';
import type { Catalog } from '../catalog';

/**
 * Cache tags shared by the storefront's read path and the API's purge hook (apps/api
 * lib/storefront-cache.ts purges these names on admin writes). Cache indefinitely, purge on change;
 * the backstop below only matters when a purge is missed. Tags end up in URLs and headers: ASCII only.
 */
export const CATALOG_TAG = 'catalog';
export const productTag = (handle: string) => `product:${handle}`;
export const collectionTag = (handle: string) => `collection:${handle}`;
export const FEATURED_TAG = 'featured';

/** Bound on staleness when a purge never arrives (API down, secret mismatch, row edited by hand). */
export const CATALOG_MAX_STALE_SECONDS = 60;

const opts = (tags: string[]) => ({ revalidate: CATALOG_MAX_STALE_SECONDS, tags });

/**
 * Tagged, cached wrappers over a Catalog. `unstable_cache` keys on the key array, not the closure,
 * so every wrapper includes its arguments in the key. Build once per store:
 *   export const cached = createCachedCatalog(catalog);
 */
export function createCachedCatalog(catalog: Catalog) {
  return {
    getFeaturedProducts: unstable_cache(() => catalog.getFeaturedProducts(), ['featured-products'], opts([CATALOG_TAG, FEATURED_TAG])),
    getCollectionProducts: (handle: string) =>
      unstable_cache(() => catalog.getCollectionProducts(handle), ['collection-products', handle], opts([CATALOG_TAG, collectionTag(handle)]))(),
    getProduct: (handle: string) =>
      unstable_cache(() => catalog.getProduct(handle), ['product', handle], opts([CATALOG_TAG, productTag(handle)]))(),
    getRatingSummary: (productId: string | null) =>
      unstable_cache(() => catalog.getRatingSummary(productId), ['rating-summary', productId ?? 'none'], opts([CATALOG_TAG]))(),
    /**
     * For generateStaticParams. Next only treats a dynamic segment as cacheable when the route exports
     * it; without one, `revalidate` is inert and the page is served no-store.
     */
    listProductHandles: () => catalog.listProductHandles(),
  };
}

export type CachedCatalog = ReturnType<typeof createCachedCatalog>;
