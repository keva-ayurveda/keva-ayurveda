/**
 * Read-only client for the public WooCommerce Store API (`/wp-json/wc/store/v1`). No keys: it sees
 * what a shopper sees (published, visible products). Pages through products, categories and
 * variations, honours X-WP-TotalPages, retries 429/5xx and network errors with backoff, waits
 * between requests, and identifies itself with a neutral User-Agent.
 *
 * Responses are untrusted data: only JSON is accepted, list routes must return arrays of objects
 * with a numeric id, and nothing from a response is executed or followed as a link.
 */
import type { WooCategory, WooProduct, WooSnapshot } from './types';

export const DEFAULT_USER_AGENT = 'commerce-engine-catalogue-import/1.0 (WooCommerce Store API reader)';
const API = 'wc/store/v1';
const MAX_BODY_BYTES = 30 * 1024 * 1024;

export interface WooClientOptions {
  /** Store root, e.g. https://shop.example.com (a WordPress install in a sub-folder keeps its path). */
  baseUrl: string;
  perPage?: number;
  timeoutMs?: number;
  /** Retries after the first attempt for 429, 5xx, timeouts and network errors. */
  retries?: number;
  /** Polite pause between requests. */
  delayMs?: number;
  /** Cap on pages per listing, as a guard against a server that never stops paging. */
  maxPages?: number;
  userAgent?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
}

export class WooHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string,
  ) {
    super(message);
    this.name = 'WooHttpError';
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Seconds or HTTP date → milliseconds, capped at a minute. */
export function retryAfterMs(header: string | null, fallback: number): number {
  if (!header) return fallback;
  const secs = Number(header);
  if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, 60_000);
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.min(Math.max(at - Date.now(), 0), 60_000) : fallback;
}

function isRecordWithId(v: unknown): v is { id: number } {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Number.isInteger((v as { id?: unknown }).id);
}

export function createWooClient(options: WooClientOptions) {
  const base = new URL(options.baseUrl);
  if (base.username || base.password) throw new Error('The store URL must not contain credentials.');
  const root = `${base.origin}${base.pathname.replace(/\/+$/, '')}`;
  const perPage = Math.min(Math.max(options.perPage ?? 100, 1), 100);
  const timeoutMs = options.timeoutMs ?? 20_000;
  const retries = options.retries ?? 4;
  const delayMs = options.delayMs ?? 400;
  const maxPages = options.maxPages ?? 200;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const log = options.log ?? (() => {});

  // Sites without pretty permalinks only answer on ?rest_route=. Decided on the first 404.
  let style: 'pretty' | 'query' = 'pretty';
  let requests = 0;

  function urlFor(route: string, params: Record<string, string | number>): string {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    return style === 'pretty'
      ? `${root}/wp-json/${API}/${route}${qs ? `?${qs}` : ''}`
      : `${root}/?rest_route=/${API}/${route}${qs ? `&${qs}` : ''}`;
  }

  async function request(route: string, params: Record<string, string | number>): Promise<{ body: unknown; headers: Headers }> {
    for (let attempt = 0; ; attempt++) {
      if (requests++ > 0) await sleep(delayMs);
      const url = urlFor(route, params);
      let res: Response;
      try {
        res = await doFetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': userAgent },
          redirect: 'follow',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        if (attempt >= retries) throw new Error(`Could not reach ${url}: ${(err as Error).message}`);
        const wait = Math.min(1000 * 2 ** attempt, 30_000);
        log(`network error on ${route}, retrying in ${wait} ms`);
        await sleep(wait);
        continue;
      }

      if (res.status === 404 && style === 'pretty' && attempt === 0 && requests === 1) {
        // First call on this site: try the permalink-free form once.
        style = 'query';
        log('wp-json not found, trying ?rest_route=');
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt >= retries) throw new WooHttpError(`HTTP ${res.status} from ${url}`, res.status, url);
        const wait = retryAfterMs(res.headers.get('retry-after'), Math.min(1000 * 2 ** attempt, 30_000));
        log(`HTTP ${res.status} on ${route}, retrying in ${wait} ms`);
        await sleep(wait);
        continue;
      }
      if (!res.ok) {
        throw new WooHttpError(
          res.status === 404
            ? `No WooCommerce Store API at ${root} (HTTP 404). WooCommerce 6.4+ with the Store API enabled is required.`
            : `HTTP ${res.status} from ${url}`,
          res.status,
          url,
        );
      }
      const type = res.headers.get('content-type') ?? '';
      if (!/json/i.test(type)) {
        throw new WooHttpError(`Expected JSON from ${url}, got "${type || 'no content type'}" (a firewall or login page?)`, res.status, url);
      }
      const length = Number(res.headers.get('content-length') ?? 0);
      if (length > MAX_BODY_BYTES) throw new WooHttpError(`Response from ${url} is too large (${length} bytes)`, res.status, url);
      const raw = await res.text();
      if (raw.length > MAX_BODY_BYTES) throw new WooHttpError(`Response from ${url} is too large`, res.status, url);
      try {
        return { body: JSON.parse(raw) as unknown, headers: res.headers };
      } catch {
        throw new WooHttpError(`Invalid JSON from ${url}`, res.status, url);
      }
    }
  }

  /** Every page of a list route. Stops at X-WP-TotalPages, an empty page, or a short page. */
  async function paged<T extends { id: number }>(route: string, params: Record<string, string | number> = {}): Promise<T[]> {
    const out: T[] = [];
    const seen = new Set<number>();
    let total: number | null = null;
    for (let page = 1; page <= maxPages; page++) {
      const { body, headers } = await request(route, { ...params, per_page: perPage, page });
      if (!Array.isArray(body)) throw new Error(`Expected a list from ${route}, got ${typeof body}`);
      const header = headers.get('x-wp-totalpages');
      if (header !== null && /^\d+$/.test(header.trim())) total = Number(header);
      let dropped = 0;
      for (const item of body) {
        if (!isRecordWithId(item)) {
          dropped++;
          continue;
        }
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item as T);
      }
      if (dropped) log(`${route}: ignored ${dropped} malformed record(s) on page ${page}`);
      log(`${route}${params.type ? ` (${params.type})` : ''}: page ${page}${total !== null ? `/${total}` : ''}, ${out.length} so far`);
      if (body.length === 0 || (total !== null && page >= total) || (total === null && body.length < perPage)) break;
      if (page === maxPages) log(`${route}: stopped at ${maxPages} pages`);
    }
    return out;
  }

  async function fetchCategories(): Promise<WooCategory[]> {
    return paged<WooCategory>('products/categories');
  }

  async function fetchProducts(): Promise<WooProduct[]> {
    // menu_order is the merchant's manual catalogue order; it becomes collection positions.
    return paged<WooProduct>('products', { orderby: 'menu_order', order: 'asc' });
  }

  async function fetchProduct(id: number): Promise<WooProduct | null> {
    const { body } = await request(`products/${id}`, {});
    return isRecordWithId(body) ? (body as WooProduct) : null;
  }

  /**
   * Variations of the given variable products: one paged `type=variation` listing, then single
   * reads for any the listing missed (older WooCommerce versions do not list variations).
   */
  async function fetchVariations(products: WooProduct[]): Promise<WooProduct[]> {
    const wanted = new Set<number>();
    for (const p of products) {
      if (p.type !== 'variable') continue;
      for (const v of p.variations ?? []) if (Number.isInteger(v?.id)) wanted.add(v.id as number);
    }
    if (!wanted.size) return [];
    let listed: WooProduct[] = [];
    try {
      listed = await paged<WooProduct>('products', { type: 'variation' });
    } catch (err) {
      if (!(err instanceof WooHttpError) || err.status !== 400) throw err;
      log('variation listing not supported; reading variations one by one');
    }
    const byId = new Map(listed.filter((v) => wanted.has(v.id)).map((v) => [v.id, v]));
    for (const id of wanted) {
      if (byId.has(id)) continue;
      try {
        const v = await fetchProduct(id);
        if (v) byId.set(id, v);
      } catch (err) {
        log(`variation ${id}: ${(err as Error).message}`);
      }
    }
    return [...byId.values()];
  }

  async function fetchSnapshot(now: () => Date = () => new Date()): Promise<WooSnapshot> {
    const categories = await fetchCategories();
    const products = await fetchProducts();
    const variations = await fetchVariations(products);
    return {
      source: { url: root, fetchedAt: now().toISOString(), api: API },
      products,
      variations,
      categories,
    };
  }

  return { fetchCategories, fetchProducts, fetchProduct, fetchVariations, fetchSnapshot, requestCount: () => requests };
}

export type WooClient = ReturnType<typeof createWooClient>;

/**
 * Read a saved snapshot (`source.json`). Accepts the importer's own format, or a bare
 * `{ products, categories, variations }` object. Records without a numeric id are dropped.
 */
export function parseSnapshot(raw: string): WooSnapshot {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('Snapshot is not valid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Snapshot must be a JSON object.');
  const obj = data as Record<string, unknown>;
  const list = <T extends { id: number }>(key: string, required: boolean): T[] => {
    const v = obj[key];
    if (v === undefined && !required) return [];
    if (!Array.isArray(v)) throw new Error(`Snapshot "${key}" must be a list.`);
    return v.filter(isRecordWithId) as T[];
  };
  const source = (obj.source ?? {}) as Record<string, unknown>;
  return {
    source: {
      url: typeof source.url === 'string' ? source.url : null,
      fetchedAt: typeof source.fetchedAt === 'string' ? source.fetchedAt : new Date(0).toISOString(),
      api: 'wc/store/v1',
    },
    products: list<WooProduct>('products', true),
    variations: list<WooProduct>('variations', false),
    categories: list<WooCategory>('categories', false),
  };
}
