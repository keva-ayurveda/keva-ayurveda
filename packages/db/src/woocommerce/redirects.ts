/**
 * Old WooCommerce URLs → new storefront URLs, as 301 redirects.
 *
 * Covers every imported product's permalink and every imported category's archive URL (with its
 * parent path when WordPress nests category URLs). Paths only: the storefront serves the same
 * domain after cut-over, so the host is dropped. Products that were not imported get no redirect.
 */

export interface Redirect {
  from: string;
  to: string;
  status: 301;
  kind: 'product' | 'collection';
  sourceId: number;
}

export interface RedirectOptions {
  /** New product URL pattern; `{handle}` is replaced. Default `/products/{handle}`. */
  productPath?: string;
  /** New collection URL pattern; `{handle}` is replaced. Default `/collections/{handle}`. */
  collectionPath?: string;
  /**
   * WordPress serves `/product/slug/`. `keep` writes that exact path, `strip` writes `/product/slug`
   * (what Next.js matches by default), `both` writes one row for each. Default `both`.
   */
  trailingSlash?: 'keep' | 'strip' | 'both';
  /** Fallback permalink bases when a record has no permalink. Defaults `/product/`, `/product-category/`. */
  productBase?: string;
  categoryBase?: string;
}

export const DEFAULT_PRODUCT_PATH = '/products/{handle}';
export const DEFAULT_COLLECTION_PATH = '/collections/{handle}';

export interface RedirectSource {
  kind: 'product' | 'collection';
  sourceId: number;
  /** Absolute permalink from WooCommerce, if any. */
  permalink: string | null;
  /** WordPress slug, for the fallback path. */
  slug: string;
  handle: string;
}

/** Validate a target pattern: a site-relative path containing `{handle}`. */
export function checkPathPattern(pattern: string): string | null {
  if (!pattern.startsWith('/') || pattern.startsWith('//')) return 'must start with a single /';
  if (!pattern.includes('{handle}')) return 'must contain {handle}';
  if (/[\s"'<>\\]/.test(pattern)) return 'must not contain spaces, quotes or angle brackets';
  return null;
}

/** Path (plus query, for plain `?product=` permalinks) of a WooCommerce URL. */
export function oldPath(permalink: string | null, fallback: string): string | null {
  if (permalink) {
    try {
      const u = new URL(permalink);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return u.pathname === '/' && u.search ? `/${u.search}` : u.pathname;
      }
    } catch {
      // Not absolute: fall through.
    }
    if (permalink.startsWith('/') && !permalink.startsWith('//')) return permalink.split('#')[0] ?? null;
  }
  return fallback.startsWith('/') ? fallback : null;
}

function withSlash(path: string): string {
  return path.includes('?') || path.endsWith('/') ? path : `${path}/`;
}

function withoutSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') && !path.includes('?') ? path.replace(/\/+$/, '') : path;
}

export function buildRedirects(sources: RedirectSource[], options: RedirectOptions = {}): Redirect[] {
  const productPath = options.productPath ?? DEFAULT_PRODUCT_PATH;
  const collectionPath = options.collectionPath ?? DEFAULT_COLLECTION_PATH;
  const mode = options.trailingSlash ?? 'both';
  const productBase = options.productBase ?? '/product/';
  const categoryBase = options.categoryBase ?? '/product-category/';

  const out: Redirect[] = [];
  const seen = new Set<string>();
  for (const s of sources) {
    const pattern = s.kind === 'product' ? productPath : collectionPath;
    const to = pattern.replace(/\{handle\}/g, s.handle);
    const base = s.kind === 'product' ? productBase : categoryBase;
    // WordPress stores non-ASCII slugs percent-encoded already; encode only what is not.
    const slug = /^[A-Za-z0-9%._~-]+$/.test(s.slug) ? s.slug : encodeURIComponent(s.slug);
    const from = oldPath(s.permalink, `${base.replace(/\/?$/, '/')}${slug}/`);
    if (!from) continue;
    const variants =
      mode === 'keep' ? [from] : mode === 'strip' ? [withoutSlash(from)] : [...new Set([withSlash(from), withoutSlash(from)])];
    for (const f of variants) {
      // No loop: skip a path that already is the target.
      if (withoutSlash(f) === withoutSlash(to) || seen.has(f)) continue;
      seen.add(f);
      out.push({ from: f, to, status: 301, kind: s.kind, sourceId: s.sourceId });
    }
  }
  return out;
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** `from,to,status` CSV with a header row. */
export function redirectsToCsv(redirects: Redirect[]): string {
  const rows = [['from', 'to', 'status'], ...redirects.map((r) => [r.from, r.to, String(r.status)])];
  return `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`;
}
