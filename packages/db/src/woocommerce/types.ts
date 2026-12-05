/**
 * Shapes for the WooCommerce importer.
 *
 * `Woo*` types describe the public WooCommerce Store API (`/wp-json/wc/store/v1`). Every field is
 * optional: the response comes from a site we do not control, so the mapper checks each value
 * before using it.
 */

// ---------- WooCommerce Store API (input) ----------

export interface WooImage {
  id?: number;
  src?: string;
  thumbnail?: string;
  srcset?: string;
  sizes?: string;
  name?: string;
  alt?: string;
}

export interface WooTermRef {
  id?: number;
  name?: string;
  slug?: string;
  link?: string;
}

export interface WooAttributeTerm {
  id?: number;
  name?: string;
  slug?: string;
  default?: boolean;
}

export interface WooAttribute {
  id?: number;
  name?: string;
  /** `pa_size` for a global attribute, null for a product-level (custom) one. */
  taxonomy?: string | null;
  has_variations?: boolean;
  terms?: WooAttributeTerm[];
}

export interface WooVariationRef {
  id?: number;
  /** `value` is the term slug (global attribute) or the raw value; '' means "any value". */
  attributes?: { name?: string; value?: string | null }[];
}

export interface WooPrices {
  /** Current price in the currency's minor units, as a string ("59900"). */
  price?: string;
  regular_price?: string;
  sale_price?: string;
  currency_code?: string;
  currency_minor_unit?: number;
  price_range?: { min_amount?: string; max_amount?: string } | null;
}

export interface WooProduct {
  id: number;
  name?: string;
  slug?: string;
  parent?: number;
  /** simple | variable | grouped | external | variation (plugins add more). */
  type?: string;
  variation?: string;
  permalink?: string;
  sku?: string;
  short_description?: string;
  description?: string;
  on_sale?: boolean;
  prices?: WooPrices;
  images?: WooImage[];
  categories?: WooTermRef[];
  tags?: WooTermRef[];
  brands?: WooTermRef[];
  attributes?: WooAttribute[];
  variations?: WooVariationRef[];
  is_purchasable?: boolean;
  is_in_stock?: boolean;
  is_on_backorder?: boolean;
  low_stock_remaining?: number | null;
  /** Not in the Store API (it lists published products only); honoured when a snapshot has it. */
  status?: string;
}

export interface WooCategory {
  id: number;
  name?: string;
  slug?: string;
  description?: string;
  parent?: number;
  count?: number;
  image?: WooImage | null;
  permalink?: string;
}

/** Everything read from one store. Written to `source.json` so an apply can replay a reviewed run. */
export interface WooSnapshot {
  source: { url: string | null; fetchedAt: string; api: 'wc/store/v1' };
  products: WooProduct[];
  /** Full variation records (prices, SKU, stock), fetched separately from their parents. */
  variations: WooProduct[];
  categories: WooCategory[];
}

// ---------- Mapped catalogue (engine rows, before matching) ----------

export type ImportStatus = 'draft' | 'active';

export interface MappedVariant {
  /** Identity within the product: JSON of [option1, option2, option3]. */
  key: string;
  sourceId: number | null;
  sku: string | null;
  /** True when WooCommerce had no SKU (or an inherited duplicate) and the importer made one. */
  skuGenerated: boolean;
  priceAmount: number;
  compareAtAmount: number | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  position: number;
  /** The Store API only says in or out of stock. Quantities come from the inventory import. */
  isInStock: boolean;
  /** Only set by WooCommerce when stock is managed and low; a hint, not a stock figure. */
  lowStockRemaining: number | null;
}

export interface MappedMedia {
  url: string;
  alt: string | null;
  position: number;
  /** Variant this image belongs to (a variation's own image); null for product images. */
  variantKey: string | null;
}

export interface MappedMetafield {
  namespace: string;
  key: string;
  value: unknown;
}

export interface MappedProduct {
  sourceId: number;
  sourceType: string;
  sourceSlug: string;
  permalink: string | null;
  title: string;
  handle: string;
  description: string | null;
  seoDescription: string | null;
  vendor: string | null;
  tags: string[];
  /** Status on WooCommerce: 'active' when published. The import status caps it. */
  sourceStatus: ImportStatus;
  /** Variant option axis names, option1..option3 order. Empty for a single-variant product. */
  options: string[];
  variants: MappedVariant[];
  media: MappedMedia[];
  metafields: MappedMetafield[];
  /** Collection handles: the product's own categories, then their ancestors. */
  collections: string[];
  isInStock: boolean;
  warnings: string[];
}

export interface MappedCollection {
  sourceId: number;
  handle: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  parentHandle: string | null;
  /** Category names from the top level down to this one. */
  path: string[];
  permalink: string | null;
  position: number;
  productCount: number;
}

export interface SkippedSource {
  sourceId: number;
  title: string;
  permalink: string | null;
  reason: string;
}

export interface MappedCatalogue {
  products: MappedProduct[];
  collections: MappedCollection[];
  skipped: SkippedSource[];
  warnings: string[];
}

// ---------- Existing engine rows (read from the database before planning) ----------

export interface ExistingVariant {
  id: string;
  sku: string | null;
  priceAmount: number;
  compareAtAmount: number | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
}

export interface ExistingProduct {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  seoDescription: string | null;
  vendor: string | null;
  status: 'draft' | 'active' | 'archived';
  tags: string[];
  hasPublishedAt: boolean;
  options: string[];
  variants: ExistingVariant[];
  mediaUrls: string[];
  collectionHandles: string[];
  /** `${namespace}/${key}` → value. */
  metafields: Record<string, unknown>;
}

export interface ExistingCollection {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  imagePath: string | null;
  hasPublishedAt: boolean;
}

/**
 * The rows an import touches: products whose handle matches, every product that owns one of the
 * imported SKUs, and collections whose handle matches.
 */
export interface ExistingState {
  products: ExistingProduct[];
  collections: ExistingCollection[];
}

export const EMPTY_STATE: ExistingState = { products: [], collections: [] };
