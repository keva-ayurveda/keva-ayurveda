/**
 * Pure mapping from a WooCommerce Store API snapshot to engine catalogue rows. No I/O.
 *
 * Decisions (see docs/woocommerce-import.md):
 * - Handles come from the WordPress slug, normalised to [a-z0-9-], with WordPress's duplicate
 *   suffixes (`-2`, `-copy`, `-copy-2`) removed when the title does not explain them.
 * - Prices are integer minor units scaled from `currency_minor_unit` to paise. A regular price
 *   above the current price becomes `compareAtAmount`.
 * - Variation attributes become option axes (max three). Other attributes are kept as metafields.
 * - Categories become manual collections; a product also joins every ancestor of its categories,
 *   which is what a WooCommerce parent-category page lists.
 * - Stock quantities are not in the Store API: only `isInStock` is recorded.
 */
import { decodeEntities, excerpt, plainText, safeImageUrl, sanitizeHtml } from './html';
import type {
  MappedCatalogue,
  MappedCollection,
  MappedMedia,
  MappedMetafield,
  MappedProduct,
  MappedVariant,
  SkippedSource,
  WooAttribute,
  WooCategory,
  WooProduct,
  WooSnapshot,
  WooTermRef,
} from './types';

export interface MapOptions {
  /** Currency the engine sells in. Products priced in another currency are skipped. */
  currency?: string;
  /** Vendor for products without a WooCommerce brand. */
  defaultVendor?: string | null;
  /** Make a SKU for variants that have none, so the inventory CSV import can address them. */
  generateSkus?: boolean;
  /** Category slugs not turned into collections. */
  skipCategorySlugs?: string[];
}

const MAX_OPTION_AXES = 3;
const HANDLE_MAX = 120;

// ---------- small helpers ----------

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

function int(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
}

/** Plain, entity-decoded single-line text. */
export function text(v: unknown): string {
  return plainText(str(v));
}

/** Lowercase [a-z0-9-] slug. Percent-encoded and accented input is folded to ASCII where possible. */
export function slugify(input: string): string {
  let s = input;
  try {
    s = decodeURIComponent(s);
  } catch {
    // Not percent-encoded; use as is.
  }
  s = decodeEntities(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s.slice(0, HANDLE_MAX).replace(/-+$/, '');
}

/**
 * Remove the suffix WordPress adds to keep slugs unique (`-2`, `-3`) and the one WooCommerce's
 * "Duplicate" action adds (`-copy`, `-copy-2`). A suffix the title explains is kept:
 * "Pack of 2" stays `pack-of-2`, "Vitamin C 1000mg" with slug `vitamin-c-1000` stays.
 */
export function cleanSlugSuffix(slug: string, title: string): string {
  const titleSlug = slugify(title);
  let s = slug;
  const copy = /^(.+?)-copy(?:-\d+)?$/.exec(s);
  if (copy && !/-copy(?:-\d+)?$/.test(titleSlug)) s = copy[1]!;
  const num = /^(.+?)-(\d{1,3})$/.exec(s);
  if (num && Number(num[2]) >= 2) {
    const base = num[1]!;
    if (base === titleSlug || !titleSlug.includes(num[2]!)) s = base;
  }
  return s;
}

/**
 * Store API prices are integer strings in the currency's minor unit (`currency_minor_unit`, 2 for
 * paise, 0 for stores set to no decimals). Returns paise, or null for a missing or malformed value.
 */
export function toPaise(raw: unknown, minorUnit: unknown): number | null {
  const s = str(raw).trim();
  if (!/^\d{1,15}$/.test(s)) return null;
  const mu = int(minorUnit);
  const unit = mu === null || mu < 0 || mu > 6 ? 2 : mu;
  const n = Number(s);
  const scaled = unit <= 2 ? n * 10 ** (2 - unit) : Math.round(n / 10 ** (unit - 2));
  return Number.isSafeInteger(scaled) ? scaled : null;
}

function priceOf(p: WooProduct): { priceAmount: number; compareAtAmount: number | null } | null {
  const prices = p.prices ?? {};
  const price = toPaise(prices.price, prices.currency_minor_unit);
  if (price === null) return null;
  const regular = toPaise(prices.regular_price, prices.currency_minor_unit);
  return { priceAmount: price, compareAtAmount: regular !== null && regular > price ? regular : null };
}

function cleanSku(v: unknown): string | null {
  const s = str(v).trim();
  return s ? s.slice(0, 64) : null;
}

/** Case-insensitive, order-preserving de-duplication of trimmed non-empty strings. */
export function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const t = v.trim();
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

export function variantKey(o1: string | null, o2: string | null, o3: string | null): string {
  return JSON.stringify([o1, o2, o3]);
}

function sameName(a: unknown, b: unknown): boolean {
  const x = text(a).toLowerCase();
  const y = text(b).toLowerCase();
  return x !== '' && x === y;
}

/** Display value of a variation attribute: the parent's term name for a slug, else the raw value. */
function termName(attr: WooAttribute, raw: string): string {
  const terms = attr.terms ?? [];
  const hit =
    terms.find((t) => str(t.slug) === raw) ??
    terms.find((t) => slugify(str(t.slug)) === slugify(raw)) ??
    terms.find((t) => text(t.name).toLowerCase() === text(raw).toLowerCase());
  return hit ? text(hit.name) || text(raw) : text(raw);
}

function cartesian(axes: string[][]): string[][] {
  return axes.reduce<string[][]>((acc, values) => acc.flatMap((row) => values.map((v) => [...row, v])), [[]]);
}

// ---------- categories ----------

interface CategoryIndex {
  byId: Map<number, MappedCollection>;
  bySlug: Map<string, MappedCollection>;
  ancestors: Map<string, string[]>;
  skippedIds: Set<number>;
  skippedSlugs: Set<string>;
}

function mapCategories(categories: WooCategory[], skipSlugs: Set<string>, warnings: string[]): CategoryIndex {
  const raw = new Map<number, WooCategory>();
  for (const c of categories) if (int(c.id) !== null) raw.set(c.id, c);

  const skippedIds = new Set<number>();
  // Seeded from the option so a product still skips `uncategorized` when the listing lacks it.
  const skippedSlugs = new Set<string>(skipSlugs);
  for (const c of raw.values()) {
    if (skipSlugs.has(str(c.slug))) {
      skippedIds.add(c.id);
      skippedSlugs.add(str(c.slug));
    }
  }

  // Ancestor chain by id, guarding against cycles in bad data.
  const chain = (c: WooCategory): WooCategory[] => {
    const out: WooCategory[] = [];
    const seen = new Set<number>([c.id]);
    let parentId = int(c.parent) ?? 0;
    while (parentId && !seen.has(parentId)) {
      const parent = raw.get(parentId);
      if (!parent) break;
      out.unshift(parent);
      seen.add(parentId);
      parentId = int(parent.parent) ?? 0;
    }
    return out;
  };

  const usedHandles = new Set<string>();
  const entries: MappedCollection[] = [];
  for (const c of raw.values()) {
    if (skippedIds.has(c.id)) continue;
    const title = text(c.name) || `Category ${c.id}`;
    let handle = slugify(str(c.slug)) || slugify(title) || `category-${c.id}`;
    if (usedHandles.has(handle)) handle = `${handle}-${c.id}`;
    usedHandles.add(handle);
    const parents = chain(c).filter((p) => !skippedIds.has(p.id));
    entries.push({
      sourceId: c.id,
      handle,
      title,
      description: sanitizeHtml(str(c.description)),
      imageUrl: c.image?.src ? safeImageUrl(str(c.image.src)) : null,
      parentHandle: null,
      path: [...parents.map((p) => text(p.name)), title],
      permalink: str(c.permalink) || null,
      position: 0,
      productCount: 0,
    });
  }

  const byId = new Map<number, MappedCollection>();
  for (const e of entries) byId.set(e.sourceId, e);
  for (const e of entries) {
    const parentId = int(raw.get(e.sourceId)?.parent) ?? 0;
    e.parentHandle = byId.get(parentId)?.handle ?? null;
  }

  // Two categories with the same name under different parents: say which parent in the title.
  const byTitle = new Map<string, MappedCollection[]>();
  for (const e of entries) byTitle.set(e.title.toLowerCase(), [...(byTitle.get(e.title.toLowerCase()) ?? []), e]);
  for (const group of byTitle.values()) {
    if (group.length < 2) continue;
    for (const e of group) {
      const parent = e.path.length > 1 ? e.path[e.path.length - 2] : null;
      if (parent) e.title = `${e.title} (${parent})`;
    }
    warnings.push(`Categories named "${group[0]!.path.at(-1)}" exist under several parents; titles include the parent.`);
  }

  // Parents before children, then by name: a stable order for collection positions.
  entries.sort((a, b) => a.path.join('\u0000').localeCompare(b.path.join('\u0000')));
  entries.forEach((e, i) => (e.position = i));

  const ancestors = new Map<string, string[]>();
  for (const e of entries) {
    const out: string[] = [];
    let parent = e.parentHandle;
    const seen = new Set<string>([e.handle]);
    while (parent && !seen.has(parent)) {
      out.push(parent);
      seen.add(parent);
      parent = entries.find((x) => x.handle === parent)?.parentHandle ?? null;
    }
    ancestors.set(e.handle, out);
  }

  const bySlug = new Map<string, MappedCollection>();
  for (const [id, e] of byId) bySlug.set(str(raw.get(id)?.slug), e);
  return { byId, bySlug, ancestors, skippedIds, skippedSlugs };
}

/** A product category the category listing did not include: make a top-level collection for it. */
function collectionFromRef(ref: WooTermRef, index: CategoryIndex, all: MappedCollection[]): MappedCollection | null {
  const id = int(ref.id);
  const title = text(ref.name);
  const handle = slugify(str(ref.slug)) || slugify(title);
  if (id === null || !handle) return null;
  const taken = all.some((c) => c.handle === handle);
  const entry: MappedCollection = {
    sourceId: id,
    handle: taken ? `${handle}-${id}` : handle,
    title: title || handle,
    description: null,
    imageUrl: null,
    parentHandle: null,
    path: [title || handle],
    permalink: str(ref.link) || null,
    position: all.length,
    productCount: 0,
  };
  all.push(entry);
  index.byId.set(id, entry);
  index.bySlug.set(str(ref.slug), entry);
  index.ancestors.set(entry.handle, []);
  return entry;
}

// ---------- products ----------

interface ProductDraft extends Omit<MappedProduct, 'handle' | 'variants' | 'media'> {
  handleBase: string;
  handleFallback: string;
  /** Prefix for generated variant SKUs (the parent product's SKU), else the handle is used. */
  skuBase: string | null;
  variantDrafts: Omit<MappedVariant, 'position'>[];
  images: { url: string; alt: string | null; variantKey: string | null }[];
}

type DraftResult = { ok: true; draft: ProductDraft } | { ok: false; reason: string };

function mapVariable(
  p: WooProduct,
  variationsById: Map<number, WooProduct>,
): { ok: true; options: string[]; variants: Omit<MappedVariant, 'position'>[]; images: { url: string; key: string }[]; warnings: string[] } | { ok: false; reason: string } {
  const warnings: string[] = [];
  const axes = (p.attributes ?? []).filter((a) => a.has_variations);
  if (!axes.length) return { ok: false, reason: 'variable product without variation attributes' };
  if (axes.length > MAX_OPTION_AXES) {
    return { ok: false, reason: `uses ${axes.length} variation attributes; the engine supports ${MAX_OPTION_AXES}` };
  }
  const options = axes.map((a) => text(a.name) || `Option ${axes.indexOf(a) + 1}`);
  const variants: Omit<MappedVariant, 'position'>[] = [];
  const images: { url: string; key: string }[] = [];
  const explicit = new Set<string>();
  const expanded: { values: string[]; v: WooProduct; anyAxes: number[] }[] = [];

  for (const ref of p.variations ?? []) {
    const id = int(ref.id);
    const v = id === null ? undefined : variationsById.get(id);
    if (!v) {
      warnings.push(`variation ${ref.id ?? '?'} could not be read; skipped`);
      continue;
    }
    const perAxis: string[][] = [];
    const anyAxes: number[] = [];
    axes.forEach((axis, i) => {
      const a = (ref.attributes ?? []).find((x) => sameName(x.name, axis.name) || (axis.taxonomy && sameName(x.name, axis.taxonomy)));
      const rawValue = str(a?.value).trim();
      if (rawValue) {
        perAxis.push([termName(axis, rawValue)]);
      } else {
        // "Any <axis>": one engine variant per value of that axis.
        anyAxes.push(i);
        perAxis.push(uniqueStrings((axis.terms ?? []).map((t) => text(t.name))));
      }
    });
    if (perAxis.some((vals) => vals.length === 0)) {
      warnings.push(`variation ${id} has an attribute with no values; skipped`);
      continue;
    }
    for (const values of cartesian(perAxis)) {
      if (anyAxes.length === 0) explicit.add(variantKey(values[0] ?? null, values[1] ?? null, values[2] ?? null));
      expanded.push({ values, v, anyAxes });
    }
  }

  const seen = new Set<string>();
  for (const { values, v, anyAxes } of expanded) {
    const o1 = values[0] ?? null;
    const o2 = values[1] ?? null;
    const o3 = values[2] ?? null;
    const key = variantKey(o1, o2, o3);
    // An explicit variation wins over one expanded from "any".
    if (seen.has(key) || (anyAxes.length && explicit.has(key))) continue;
    const price = priceOf(v);
    if (!price) {
      warnings.push(`variation ${v.id} (${values.join(' / ')}) has no price; skipped`);
      continue;
    }
    seen.add(key);
    if (anyAxes.length) {
      warnings.push(`variation ${v.id} applies to any ${anyAxes.map((i) => options[i]).join(' and ')}; expanded to ${values.join(' / ')}`);
    }
    variants.push({
      key,
      sourceId: v.id,
      sku: anyAxes.length ? null : cleanSku(v.sku),
      skuGenerated: false,
      ...price,
      option1: o1,
      option2: o2,
      option3: o3,
      isInStock: v.is_in_stock !== false,
      lowStockRemaining: int(v.low_stock_remaining),
    });
    const img = v.images?.[0]?.src ? safeImageUrl(str(v.images[0].src)) : null;
    if (img) images.push({ url: img, key });
  }
  if (!variants.length) return { ok: false, reason: 'no purchasable variations' };
  return { ok: true, options, variants, images, warnings };
}

function draftProduct(
  p: WooProduct,
  variationsById: Map<number, WooProduct>,
  categories: CategoryIndex,
  allCollections: MappedCollection[],
  opts: Required<MapOptions>,
): DraftResult {
  const type = str(p.type) || 'simple';
  if (type === 'grouped') return { ok: false, reason: 'grouped product: its child products are imported on their own' };
  if (type === 'external') return { ok: false, reason: 'external/affiliate product: sold on another site' };
  if (type === 'variation') return { ok: false, reason: 'variation listed as a product' };

  const currency = str(p.prices?.currency_code);
  if (currency && currency.toUpperCase() !== opts.currency.toUpperCase()) {
    return { ok: false, reason: `priced in ${currency}, the store sells in ${opts.currency}` };
  }

  const title = text(p.name) || `Product ${p.id}`;
  const warnings: string[] = [];
  let options: string[] = [];
  let variants: Omit<MappedVariant, 'position'>[];
  let variationImages: { url: string; key: string }[] = [];

  if (type === 'variable') {
    const r = mapVariable(p, variationsById);
    if (!r.ok) return r;
    options = r.options;
    variants = r.variants;
    variationImages = r.images;
    warnings.push(...r.warnings);
  } else {
    const price = priceOf(p);
    if (!price) return { ok: false, reason: 'no price' };
    if (type !== 'simple') warnings.push(`WooCommerce type "${type}" imported as a single-variant product`);
    variants = [
      {
        key: variantKey(null, null, null),
        sourceId: null,
        sku: cleanSku(p.sku),
        skuGenerated: false,
        ...price,
        option1: null,
        option2: null,
        option3: null,
        isInStock: p.is_in_stock !== false,
        lowStockRemaining: int(p.low_stock_remaining),
      },
    ];
  }
  if (variants.some((v) => v.priceAmount === 0)) warnings.push('has a variant priced at 0');

  // A variation with no SKU of its own shows the parent's (WooCommerce keeps SKUs unique, so a
  // variation SKU equal to the parent's is always inherited): treat it and repeats as missing.
  const parentSku = cleanSku(p.sku);
  if (type === 'variable' && parentSku && variants.length > 1) {
    for (const v of variants) if (v.sku && v.sku.toLowerCase() === parentSku.toLowerCase()) v.sku = null;
  }
  const skuCount = new Map<string, number>();
  for (const v of variants) if (v.sku) skuCount.set(v.sku.toLowerCase(), (skuCount.get(v.sku.toLowerCase()) ?? 0) + 1);
  for (const v of variants) {
    if (v.sku && (skuCount.get(v.sku.toLowerCase()) ?? 0) > 1) v.sku = null;
  }

  // Images: product gallery in order, then variation images not already in it.
  const images: ProductDraft['images'] = [];
  const seenUrls = new Set<string>();
  for (const img of p.images ?? []) {
    const url = img?.src ? safeImageUrl(str(img.src)) : null;
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    images.push({ url, alt: text(img.alt) || title, variantKey: null });
  }
  for (const img of variationImages) {
    if (seenUrls.has(img.url)) continue;
    seenUrls.add(img.url);
    images.push({ url: img.url, alt: title, variantKey: img.key });
  }

  // Description: short description first (WooCommerce shows it beside the price), then the long one.
  const short = sanitizeHtml(str(p.short_description));
  const long = sanitizeHtml(str(p.description));
  const description = short && long && !plainText(long).includes(plainText(short)) ? `${short}\n${long}` : (long ?? short);
  const seoDescription = excerpt(plainText(str(p.short_description)) || plainText(str(p.description)));

  // Collections: own categories first, then their ancestors.
  const collections: string[] = [];
  for (const ref of p.categories ?? []) {
    const id = int(ref.id);
    if ((id !== null && categories.skippedIds.has(id)) || categories.skippedSlugs.has(str(ref.slug))) continue;
    const c =
      (id !== null ? categories.byId.get(id) : undefined) ??
      categories.bySlug.get(str(ref.slug)) ??
      collectionFromRef(ref, categories, allCollections);
    if (c && !collections.includes(c.handle)) collections.push(c.handle);
  }
  for (const handle of [...collections]) {
    for (const a of categories.ancestors.get(handle) ?? []) if (!collections.includes(a)) collections.push(a);
  }

  // Attributes that do not make variants are product facts (e.g. weight, material): keep them.
  const metafields: MappedMetafield[] = [
    {
      namespace: 'import',
      key: 'woocommerce',
      value: { id: p.id, type, slug: str(p.slug), permalink: str(p.permalink) || null },
    },
  ];
  for (const a of p.attributes ?? []) {
    if (a.has_variations) continue;
    const label = text(a.name);
    const values = uniqueStrings((a.terms ?? []).map((t) => text(t.name)));
    const key = slugify(label).replace(/-/g, '_');
    if (!label || !key || !values.length) continue;
    metafields.push({ namespace: 'attributes', key, value: { label, values } });
  }

  const status = str(p.status);
  const brand = (p.brands ?? []).map((b) => text(b.name)).find(Boolean);
  const slug = slugify(str(p.slug)) || slugify(title) || `product-${p.id}`;
  const cleaned = cleanSlugSuffix(slug, title) || slug;

  return {
    ok: true,
    draft: {
      sourceId: p.id,
      sourceType: type,
      sourceSlug: str(p.slug),
      permalink: str(p.permalink) || null,
      title,
      handleBase: cleaned,
      handleFallback: slug,
      skuBase: type === 'variable' ? parentSku : null,
      description,
      seoDescription,
      vendor: brand || opts.defaultVendor || null,
      tags: uniqueStrings((p.tags ?? []).map((t) => text(t.name))),
      sourceStatus: !status || status === 'publish' ? 'active' : 'draft',
      options,
      variantDrafts: variants,
      images,
      metafields,
      collections,
      isInStock: variants.some((v) => v.isInStock),
      warnings,
    },
  };
}

/** Option values as an uppercase SKU fragment: ["Large", "Red"] → "LARGE-RED". */
function skuPart(values: (string | null)[]): string {
  return values
    .filter((v): v is string => !!v)
    .map((v) => slugify(v).toUpperCase())
    .filter(Boolean)
    .join('-');
}

/**
 * Map a snapshot to engine rows. Deterministic: the same snapshot always gives the same handles,
 * SKUs and order.
 */
export function mapCatalogue(snapshot: WooSnapshot, options: MapOptions = {}): MappedCatalogue {
  const opts: Required<MapOptions> = {
    currency: options.currency ?? 'INR',
    defaultVendor: options.defaultVendor ?? null,
    generateSkus: options.generateSkus ?? true,
    skipCategorySlugs: options.skipCategorySlugs ?? ['uncategorized'],
  };
  const warnings: string[] = [];
  const skipped: SkippedSource[] = [];
  const categories = mapCategories(snapshot.categories ?? [], new Set(opts.skipCategorySlugs), warnings);
  const allCollections = [...categories.byId.values()].sort((a, b) => a.position - b.position);

  const variationsById = new Map<number, WooProduct>();
  for (const v of snapshot.variations ?? []) if (int(v?.id) !== null) variationsById.set(v.id, v);

  const seenIds = new Set<number>();
  const drafts: ProductDraft[] = [];
  for (const p of snapshot.products ?? []) {
    if (!p || int(p.id) === null || seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    const r = draftProduct(p, variationsById, categories, allCollections, opts);
    if (r.ok) drafts.push(r.draft);
    else skipped.push({ sourceId: p.id, title: text(p.name) || `Product ${p.id}`, permalink: str(p.permalink) || null, reason: r.reason });
  }

  // Handles: a product whose slug is already clean keeps it; a cleaned one that would collide
  // falls back to its original slug, then to `<slug>-<id>`.
  const taken = new Set<string>();
  const handles = new Map<number, string>();
  const ordered = [...drafts].sort((a, b) => Number(a.handleBase !== a.handleFallback) - Number(b.handleBase !== b.handleFallback));
  for (const d of ordered) {
    let h = d.handleBase;
    if (taken.has(h)) h = d.handleFallback;
    if (taken.has(h)) h = `${d.handleFallback}-${d.sourceId}`.slice(0, HANDLE_MAX + 12);
    taken.add(h);
    handles.set(d.sourceId, h);
  }

  // SKUs: real ones win; a real SKU repeated by a later product, or a generated one that would
  // clash, gets the WooCommerce id appended. The inventory CSV import addresses variants by SKU.
  const realOwner = new Map<string, number>();
  for (const d of drafts) {
    for (const v of d.variantDrafts) if (v.sku && !realOwner.has(v.sku.toLowerCase())) realOwner.set(v.sku.toLowerCase(), d.sourceId);
  }
  const assigned = new Set<string>();
  const products: MappedProduct[] = [];
  for (const d of drafts) {
    const handle = handles.get(d.sourceId)!;
    const variants: MappedVariant[] = d.variantDrafts.map((v, position) => {
      let sku = v.sku;
      let skuGenerated = v.skuGenerated;
      if (sku) {
        const k = sku.toLowerCase();
        if (realOwner.get(k) !== d.sourceId || assigned.has(k)) {
          const next = `${sku}-${d.sourceId}`;
          d.warnings.push(`SKU ${sku} is also used by another product; this variant gets ${next}`);
          sku = next;
          skuGenerated = true;
        }
      } else if (opts.generateSkus) {
        const part = skuPart([v.option1, v.option2, v.option3]);
        const base = d.skuBase ?? handle.toUpperCase();
        sku = part ? `${base}-${part}` : base;
        if (realOwner.has(sku.toLowerCase()) || assigned.has(sku.toLowerCase())) sku = `${sku}-${d.sourceId}`;
        skuGenerated = true;
      }
      if (sku) assigned.add(sku.toLowerCase());
      return { ...v, sku, skuGenerated, position };
    });
    const generated = variants.filter((v) => v.skuGenerated).length;
    if (generated) d.warnings.push(`${generated} variant SKU${generated === 1 ? '' : 's'} generated`);

    const media: MappedMedia[] = d.images.map((img, position) => ({ ...img, position }));
    const { handleBase: _b, handleFallback: _f, skuBase: _s, variantDrafts: _v, images: _i, ...rest } = d;
    products.push({ ...rest, handle, variants, media });
  }

  // Membership counts for the summary.
  for (const p of products) {
    for (const h of p.collections) {
      const c = allCollections.find((x) => x.handle === h);
      if (c) c.productCount += 1;
    }
  }

  return { products, collections: allCollections, skipped, warnings };
}
