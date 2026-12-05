/**
 * Import plan: compare the mapped catalogue with the rows already in the engine and list, per
 * collection and product, the exact row operations an apply would run. Pure: the apply path runs
 * `planProduct` again inside each product's transaction against freshly read rows, so what is
 * written is always what this module decides.
 *
 * Rules that make re-runs safe:
 * - Match a product by handle, else by any of its SKUs. Never change an existing handle.
 * - Never delete: variants, images, tags, options and collection links are only added.
 * - Title, description, prices, compare-at prices and SKUs follow WooCommerce on every run.
 * - Status only moves forward (draft → active when the run asks for active); archived is left alone.
 * - Collections that exist keep their title; only empty description and image are filled.
 * - A run against rows it already wrote plans no operations ("unchanged").
 */
import type {
  ExistingCollection,
  ExistingProduct,
  ExistingState,
  ExistingVariant,
  ImportStatus,
  MappedCatalogue,
  MappedCollection,
  MappedProduct,
  MappedVariant,
  SkippedSource,
} from './types';
import type { Redirect } from './redirects';

export interface ProductValues {
  title: string;
  handle: string;
  description: string | null;
  seoDescription: string | null;
  vendor: string | null;
  tags: string[];
  status: 'draft' | 'active' | 'archived';
}

export interface VariantValues {
  sku: string | null;
  priceAmount: number;
  compareAtAmount: number | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  position: number;
}

export interface CollectionValues {
  title: string;
  description: string | null;
  imagePath: string | null;
  position: number;
}

/**
 * One row operation. `publish` sets published_at to the time of the apply. Variant references
 * use the variant key; the executor resolves keys to ids (existing ids come from `variantIds`).
 */
export type RowOp =
  | { op: 'insert_collection'; handle: string; values: CollectionValues; publish: boolean }
  | { op: 'update_collection'; id: string; handle: string; set: Partial<Pick<CollectionValues, 'description' | 'imagePath'>>; publish: boolean }
  | { op: 'insert_product'; values: ProductValues; publish: boolean }
  | { op: 'update_product'; id: string; set: Partial<ProductValues>; publish: boolean }
  | { op: 'insert_option'; name: string; position: number }
  | { op: 'insert_variant'; key: string; values: VariantValues }
  | { op: 'update_variant'; id: string; key: string; set: Partial<VariantValues> }
  | { op: 'ensure_stock_row'; key: string }
  | { op: 'insert_media'; url: string; alt: string | null; position: number; variantKey: string | null }
  | { op: 'upsert_metafield'; namespace: string; key: string; value: unknown }
  | { op: 'link_collection'; handle: string; position: number };

export type PlanAction = 'create' | 'update' | 'skip';

export interface VariantPlan {
  key: string;
  label: string;
  sku: string | null;
  skuGenerated: boolean;
  priceAmount: number;
  compareAtAmount: number | null;
  isInStock: boolean;
  lowStockRemaining: number | null;
  existingId: string | null;
}

export interface ProductPlan {
  action: PlanAction;
  /** Why nothing is written: 'unchanged' or a conflict. */
  reason?: string;
  matchedBy?: 'handle' | 'sku';
  existingId?: string;
  sourceId: number;
  sourceType: string;
  sourceSlug: string;
  permalink: string | null;
  title: string;
  /** Handle the product has after the import (an existing product keeps its own). */
  handle: string;
  status: 'draft' | 'active' | 'archived';
  isInStock: boolean;
  changes: string[];
  warnings: string[];
  variants: VariantPlan[];
  /** Existing variant ids by variant key, for the executor. */
  variantIds: Record<string, string>;
  ops: RowOp[];
}

export interface CollectionPlan {
  action: PlanAction;
  reason?: string;
  existingId?: string;
  sourceId: number;
  handle: string;
  title: string;
  path: string[];
  parentHandle: string | null;
  permalink: string | null;
  productCount: number;
  ops: RowOp[];
}

export interface PlanCounts {
  create: number;
  update: number;
  unchanged: number;
  skipped: number;
}

export interface ImportPlan {
  version: 1;
  generatedAt: string;
  source: { url: string | null; fetchedAt: string };
  status: ImportStatus;
  /** 'database' when existing rows were read; 'none' when planned against an empty store. */
  comparedWith: 'database' | 'none';
  totals: {
    products: PlanCounts;
    variants: { create: number; update: number; outOfStock: number; generatedSkus: number };
    collections: PlanCounts;
    images: number;
    redirects: number;
  };
  collections: CollectionPlan[];
  products: ProductPlan[];
  /** WooCommerce products the mapper could not import (grouped, external, no price...). */
  notImported: SkippedSource[];
  redirects: Redirect[];
  warnings: string[];
}

export interface PlanOptions {
  status: ImportStatus;
}

// ---------- helpers ----------

/** JSON with object keys sorted, so a jsonb round trip (which reorders keys) compares equal. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function variantLabel(v: { option1: string | null; option2: string | null; option3: string | null }): string {
  const parts = [v.option1, v.option2, v.option3].filter((x): x is string => !!x);
  return parts.length ? parts.join(' / ') : 'default';
}

function sameTuple(a: { option1: string | null; option2: string | null; option3: string | null }, b: typeof a): boolean {
  return (a.option1 ?? null) === (b.option1 ?? null) && (a.option2 ?? null) === (b.option2 ?? null) && (a.option3 ?? null) === (b.option3 ?? null);
}

const lower = (s: string | null | undefined) => (s ?? '').toLowerCase();

function money(paise: number | null): string {
  return paise === null ? 'none' : (paise / 100).toFixed(2);
}

function variantPlans(p: MappedProduct, ids: Record<string, string>): VariantPlan[] {
  return p.variants.map((v) => ({
    key: v.key,
    label: variantLabel(v),
    sku: v.sku,
    skuGenerated: v.skuGenerated,
    priceAmount: v.priceAmount,
    compareAtAmount: v.compareAtAmount,
    isInStock: v.isInStock,
    lowStockRemaining: v.lowStockRemaining,
    existingId: ids[v.key] ?? null,
  }));
}

function variantValues(v: MappedVariant, position: number): VariantValues {
  return {
    sku: v.sku,
    priceAmount: v.priceAmount,
    compareAtAmount: v.compareAtAmount,
    option1: v.option1,
    option2: v.option2,
    option3: v.option3,
    position,
  };
}

// ---------- products ----------

/** Which existing product (if any) this mapped product is, or why it cannot be decided. */
function matchProduct(
  p: MappedProduct,
  state: ExistingState,
): { target?: ExistingProduct; matchedBy?: 'handle' | 'sku'; conflict?: string } {
  const byHandle = state.products.find((e) => e.handle === p.handle);
  const skus = p.variants.map((v) => lower(v.sku)).filter(Boolean);
  const owners = new Map<string, ExistingProduct>();
  const clashes: string[] = [];
  for (const e of state.products) {
    for (const ev of e.variants) {
      if (ev.sku && skus.includes(lower(ev.sku))) {
        owners.set(e.id, e);
        if (byHandle && e.id !== byHandle.id) clashes.push(`${ev.sku} (on ${e.handle})`);
      }
    }
  }
  if (byHandle) {
    if (clashes.length) return { conflict: `SKU already used by another product: ${clashes.join(', ')}` };
    return { target: byHandle, matchedBy: 'handle' };
  }
  if (owners.size > 1) {
    return { conflict: `SKUs belong to several existing products: ${[...owners.values()].map((e) => e.handle).join(', ')}` };
  }
  const [only] = owners.values();
  return only ? { target: only, matchedBy: 'sku' } : {};
}

function createOps(p: MappedProduct, status: ProductValues['status']): RowOp[] {
  const ops: RowOp[] = [
    {
      op: 'insert_product',
      values: {
        title: p.title,
        handle: p.handle,
        description: p.description,
        seoDescription: p.seoDescription,
        vendor: p.vendor,
        tags: p.tags,
        status,
      },
      publish: status === 'active',
    },
  ];
  p.options.forEach((name, position) => ops.push({ op: 'insert_option', name, position }));
  p.variants.forEach((v, i) => ops.push({ op: 'insert_variant', key: v.key, values: variantValues(v, i) }));
  p.variants.forEach((v) => ops.push({ op: 'ensure_stock_row', key: v.key }));
  p.media.forEach((m) => ops.push({ op: 'insert_media', url: m.url, alt: m.alt, position: m.position, variantKey: m.variantKey }));
  p.metafields.forEach((m) => ops.push({ op: 'upsert_metafield', namespace: m.namespace, key: m.key, value: m.value }));
  p.collections.forEach((handle, position) => ops.push({ op: 'link_collection', handle, position }));
  return ops;
}

function updateOps(
  p: MappedProduct,
  e: ExistingProduct,
  opts: PlanOptions,
): { ops: RowOp[]; changes: string[]; warnings: string[]; variantIds: Record<string, string>; status: ProductValues['status'] } {
  const ops: RowOp[] = [];
  const changes: string[] = [];
  const warnings: string[] = [];

  // Product fields.
  const set: Partial<ProductValues> = {};
  if (p.title !== e.title) {
    set.title = p.title;
    changes.push('title');
  }
  if ((p.description ?? null) !== (e.description ?? null)) {
    set.description = p.description;
    changes.push('description');
  }
  if (!e.seoDescription && p.seoDescription) {
    set.seoDescription = p.seoDescription;
    changes.push('SEO description (was empty)');
  }
  if (!e.vendor && p.vendor) {
    set.vendor = p.vendor;
    changes.push('vendor (was empty)');
  }
  const haveTags = new Set(e.tags.map(lower));
  const newTags = p.tags.filter((t) => !haveTags.has(lower(t)));
  if (newTags.length) {
    set.tags = [...e.tags, ...newTags];
    changes.push(`tags +${newTags.length}`);
  }
  let status = e.status;
  let publish = false;
  if (opts.status === 'active' && p.sourceStatus === 'active' && e.status === 'draft') {
    set.status = 'active';
    status = 'active';
    publish = !e.hasPublishedAt;
    changes.push('status draft → active');
  }
  if (Object.keys(set).length) ops.push({ op: 'update_product', id: e.id, set, publish });

  // Options: written only for a product that has none.
  if (p.options.length && !e.options.length) {
    p.options.forEach((name, position) => ops.push({ op: 'insert_option', name, position }));
    changes.push(`options ${p.options.join(', ')}`);
  } else if (p.options.length && p.options.map(lower).join('|') !== e.options.map(lower).join('|')) {
    warnings.push(`option names differ (engine: ${e.options.join(', ')}; WooCommerce: ${p.options.join(', ')}); left as they are`);
  }

  // Variants: match by SKU, then by option values. Unmatched existing variants are left alone.
  const variantIds: Record<string, string> = {};
  const claimed = new Set<string>();
  const free = (pred: (ev: ExistingVariant) => boolean) => e.variants.find((ev) => !claimed.has(ev.id) && pred(ev));
  let nextPosition = e.variants.length;
  const inserted: MappedVariant[] = [];
  for (const v of p.variants) {
    const ev = (v.sku ? free((x) => !!x.sku && lower(x.sku) === lower(v.sku)) : undefined) ?? free((x) => sameTuple(x, v));
    if (!ev) {
      if (e.variants.some((x) => sameTuple(x, v))) {
        warnings.push(`variant ${variantLabel(v)} matches an existing variant already paired with another; not added`);
        continue;
      }
      inserted.push(v);
      continue;
    }
    claimed.add(ev.id);
    variantIds[v.key] = ev.id;
    const vs: Partial<VariantValues> = {};
    const label = variantLabel(v);
    if (v.sku && lower(v.sku) !== lower(ev.sku) && !(v.skuGenerated && ev.sku)) {
      vs.sku = v.sku;
      changes.push(`${label}: SKU ${ev.sku ?? 'none'} → ${v.sku}`);
    }
    if (v.priceAmount !== ev.priceAmount) {
      vs.priceAmount = v.priceAmount;
      changes.push(`${label}: price ${money(ev.priceAmount)} → ${money(v.priceAmount)}`);
    }
    if ((v.compareAtAmount ?? null) !== (ev.compareAtAmount ?? null)) {
      vs.compareAtAmount = v.compareAtAmount;
      changes.push(`${label}: compare-at ${money(ev.compareAtAmount)} → ${money(v.compareAtAmount)}`);
    }
    if (!sameTuple(ev, v)) {
      // Matched by SKU with different option values. Rename only if no other variant holds them.
      if (e.variants.some((x) => x.id !== ev.id && sameTuple(x, v))) {
        warnings.push(`variant ${ev.sku ?? ev.id}: option values differ but ${label} is taken; left as they are`);
      } else {
        vs.option1 = v.option1;
        vs.option2 = v.option2;
        vs.option3 = v.option3;
        changes.push(`${variantLabel(ev)} renamed to ${label}`);
      }
    }
    if (Object.keys(vs).length) ops.push({ op: 'update_variant', id: ev.id, key: v.key, set: vs });
  }
  for (const v of inserted) {
    ops.push({ op: 'insert_variant', key: v.key, values: variantValues(v, nextPosition++) });
    ops.push({ op: 'ensure_stock_row', key: v.key });
    changes.push(`new variant ${variantLabel(v)}`);
  }

  // Media: append images not already on the product.
  const haveUrls = new Set(e.mediaUrls);
  let mediaPosition = e.mediaUrls.length;
  let addedMedia = 0;
  for (const m of p.media) {
    if (haveUrls.has(m.url)) continue;
    haveUrls.add(m.url);
    ops.push({ op: 'insert_media', url: m.url, alt: m.alt, position: mediaPosition++, variantKey: m.variantKey });
    addedMedia++;
  }
  if (addedMedia) changes.push(`images +${addedMedia}`);

  // Metafields: upsert when the value differs.
  for (const m of p.metafields) {
    const current = e.metafields[`${m.namespace}/${m.key}`];
    if (current !== undefined && stableStringify(current) === stableStringify(m.value)) continue;
    ops.push({ op: 'upsert_metafield', namespace: m.namespace, key: m.key, value: m.value });
    changes.push(`metafield ${m.namespace}.${m.key}`);
  }

  // Collections: add missing links.
  const haveCollections = new Set(e.collectionHandles);
  const added: string[] = [];
  p.collections.forEach((handle, position) => {
    if (haveCollections.has(handle)) return;
    ops.push({ op: 'link_collection', handle, position });
    added.push(handle);
  });
  if (added.length) changes.push(`collections +${added.length} (${added.join(', ')})`);

  return { ops, changes, warnings, variantIds, status };
}

/** Plan one product against the existing rows. */
export function planProduct(p: MappedProduct, state: ExistingState, opts: PlanOptions): ProductPlan {
  const base = {
    sourceId: p.sourceId,
    sourceType: p.sourceType,
    sourceSlug: p.sourceSlug,
    permalink: p.permalink,
    title: p.title,
    isInStock: p.isInStock,
  };
  const match = matchProduct(p, state);
  if (match.conflict) {
    return {
      ...base,
      action: 'skip',
      reason: match.conflict,
      handle: p.handle,
      status: 'draft',
      changes: [],
      warnings: [...p.warnings],
      variants: variantPlans(p, {}),
      variantIds: {},
      ops: [],
    };
  }
  if (!match.target) {
    const status: ProductValues['status'] = opts.status === 'active' && p.sourceStatus === 'active' ? 'active' : 'draft';
    return {
      ...base,
      action: 'create',
      handle: p.handle,
      status,
      changes: ['new product'],
      warnings: [...p.warnings],
      variants: variantPlans(p, {}),
      variantIds: {},
      ops: createOps(p, status),
    };
  }
  const e = match.target;
  const u = updateOps(p, e, opts);
  const warnings = [...p.warnings, ...u.warnings];
  if (match.matchedBy === 'sku' && e.handle !== p.handle) {
    warnings.push(`matched existing product ${e.handle} by SKU; its handle is kept`);
  }
  return {
    ...base,
    action: u.ops.length ? 'update' : 'skip',
    ...(u.ops.length ? {} : { reason: 'unchanged' }),
    matchedBy: match.matchedBy,
    existingId: e.id,
    handle: e.handle,
    status: u.status,
    changes: u.changes,
    warnings,
    variants: variantPlans(p, u.variantIds),
    variantIds: u.variantIds,
    ops: u.ops,
  };
}

// ---------- collections ----------

export function planCollection(c: MappedCollection, state: ExistingState, opts: PlanOptions): CollectionPlan {
  const base = {
    sourceId: c.sourceId,
    handle: c.handle,
    title: c.title,
    path: c.path,
    parentHandle: c.parentHandle,
    permalink: c.permalink,
    productCount: c.productCount,
  };
  const e: ExistingCollection | undefined = state.collections.find((x) => x.handle === c.handle);
  if (!e) {
    return {
      ...base,
      action: 'create',
      ops: [
        {
          op: 'insert_collection',
          handle: c.handle,
          values: { title: c.title, description: c.description, imagePath: c.imageUrl, position: c.position },
          publish: opts.status === 'active',
        },
      ],
    };
  }
  const set: { description?: string; imagePath?: string } = {};
  if (!e.description && c.description) set.description = c.description;
  if (!e.imagePath && c.imageUrl) set.imagePath = c.imageUrl;
  const publish = opts.status === 'active' && !e.hasPublishedAt;
  if (!Object.keys(set).length && !publish) return { ...base, action: 'skip', reason: 'unchanged', existingId: e.id, ops: [] };
  return { ...base, action: 'update', existingId: e.id, ops: [{ op: 'update_collection', id: e.id, handle: c.handle, set, publish }] };
}

// ---------- whole plan ----------

function counts(items: { action: PlanAction; reason?: string }[]): PlanCounts {
  return {
    create: items.filter((i) => i.action === 'create').length,
    update: items.filter((i) => i.action === 'update').length,
    unchanged: items.filter((i) => i.action === 'skip' && i.reason === 'unchanged').length,
    skipped: items.filter((i) => i.action === 'skip' && i.reason !== 'unchanged').length,
  };
}

export interface BuildPlanInput {
  catalogue: MappedCatalogue;
  existing: ExistingState;
  comparedWith: 'database' | 'none';
  source: { url: string | null; fetchedAt: string };
  options: PlanOptions;
  /** Built from the product plans by the caller (handles may change on SKU matches). */
  redirects?: (products: ProductPlan[], collections: CollectionPlan[]) => Redirect[];
  generatedAt?: string;
}

export function buildPlan(input: BuildPlanInput): ImportPlan {
  const { catalogue, existing, options } = input;
  const collections = catalogue.collections.map((c) => planCollection(c, existing, options));
  const products = catalogue.products.map((p) => planProduct(p, existing, options));
  const redirects = input.redirects ? input.redirects(products, collections) : [];

  const written = products.filter((p) => p.action !== 'skip');
  const variantOps = written.flatMap((p) => p.ops);
  const warnings = [...catalogue.warnings];
  if (input.comparedWith === 'none') {
    warnings.push('Planned against an empty store (no database). Run with DATABASE_URL set to see updates and conflicts.');
  }
  const outOfStock = products.filter((p) => p.action !== 'skip' || p.reason === 'unchanged').flatMap((p) => p.variants).filter((v) => !v.isInStock).length;

  return {
    version: 1,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    source: input.source,
    status: options.status,
    comparedWith: input.comparedWith,
    totals: {
      products: counts(products),
      variants: {
        create: variantOps.filter((o) => o.op === 'insert_variant').length,
        update: variantOps.filter((o) => o.op === 'update_variant').length,
        outOfStock,
        generatedSkus: products.flatMap((p) => p.variants).filter((v) => v.skuGenerated).length,
      },
      collections: counts(collections),
      images: variantOps.filter((o) => o.op === 'insert_media').length,
      redirects: redirects.length,
    },
    collections,
    products,
    notImported: catalogue.skipped,
    redirects,
    warnings,
  };
}
