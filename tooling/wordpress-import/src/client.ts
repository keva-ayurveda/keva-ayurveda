/**
 * Read-only client for the public WordPress REST API (`/wp-json/wp/v2`). No keys: it sees what a
 * visitor sees (published posts). Pages through posts, categories and tags, honours
 * X-WP-TotalPages, retries 429/5xx and network errors with backoff, and waits between requests.
 *
 * Responses are untrusted data: only JSON arrays of objects with a numeric id are accepted, every
 * field is read by name and type-checked, and nothing from a response is executed.
 */
import { decodeEntities } from '@store/db/html';
import type { WpMedia, WpMediaSize, WpPost, WpSnapshot, WpTerm, WpYoast } from './types';

export const USER_AGENT = 'blog-import/1.0 (WordPress REST API reader)';
const API = 'wp-json/wp/v2';
const MAX_PAGES = 200;

export interface HttpOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
  timeoutMs?: number;
  retries?: number;
  /** Pause before every request after the first. */
  delayMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A sequential, polite fetch: one request at a time, with a pause, a timeout and retries. */
export function createHttp(options: HttpOptions = {}) {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const log = options.log ?? (() => {});
  const timeoutMs = options.timeoutMs ?? 30_000;
  const retries = options.retries ?? 3;
  const delayMs = options.delayMs ?? 250;
  let requests = 0;

  async function request(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      if (requests++ > 0) await sleep(delayMs);
      let res: Response;
      try {
        res = await doFetch(url, {
          ...init,
          headers: { 'user-agent': USER_AGENT, ...(init.headers as Record<string, string> | undefined) },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        if (attempt >= retries) throw new Error(`Request failed: ${url} (${err instanceof Error ? err.message : String(err)})`);
        const wait = Math.min(1000 * 2 ** attempt, 30_000);
        log(`network error on ${url}, retrying in ${wait} ms`);
        await sleep(wait);
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await res.body?.cancel().catch(() => {});
        const after = Number(res.headers.get('retry-after'));
        const wait = Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 60_000) : Math.min(1000 * 2 ** attempt, 30_000);
        log(`HTTP ${res.status} on ${url}, retrying in ${wait} ms`);
        await sleep(wait);
        continue;
      }
      return res;
    }
  }

  return { request, requestCount: () => requests };
}

export type Http = ReturnType<typeof createHttp>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const rendered = (v: unknown): string => str(rec(v).rendered);
const idList = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : []);

/** A schema.org value that may be one string or a list of strings. Null when the field is absent. */
function stringList(v: unknown): string[] | null {
  if (typeof v === 'string') return v.trim() ? [v] : null;
  if (Array.isArray(v)) {
    const items = v.filter((s): s is string => typeof s === 'string' && !!s.trim());
    return items.length ? items : null;
  }
  return null;
}

export function pickYoast(raw: unknown): WpYoast {
  const y = rec(raw);
  const graph = rec(y.schema)['@graph'];
  const nodes = Array.isArray(graph) ? graph.map(rec) : [];
  const article = nodes.find((n) => {
    const t = n['@type'];
    const types = Array.isArray(t) ? t : [t];
    return types.some((x) => typeof x === 'string' && /Article$|^BlogPosting$/.test(x));
  });
  const og = Array.isArray(y.og_image) ? rec(y.og_image[0]) : {};
  return {
    title: strOrNull(y.title),
    description: strOrNull(y.description),
    ogImage: strOrNull(og.url),
    articleSection: article ? stringList(article.articleSection) : null,
    keywords: article ? stringList(article.keywords) : null,
  };
}

function metaContent(head: string, attr: 'name' | 'property', key: string): string | null {
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!new RegExp(`\\s${attr}\\s*=\\s*["']${key}["']`, 'i').test(tag)) continue;
    const content = /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const text = decodeEntities(content?.[1] ?? content?.[2] ?? '').replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  return null;
}

/**
 * What the live page's `<head>` says about itself, entities decoded; null where absent or empty.
 * `description` is `<meta name="description">`, `ogDescription` is `<meta property="og:description">`.
 */
export function pickPageMeta(html: string): { description: string | null; ogDescription: string | null } {
  const end = html.search(/<\/head>/i);
  const head = end === -1 ? html : html.slice(0, end);
  return { description: metaContent(head, 'name', 'description'), ogDescription: metaContent(head, 'property', 'og:description') };
}

export function pickMedia(raw: unknown): WpMedia | null {
  const m = rec(raw);
  const id = num(m.id);
  const sourceUrl = str(m.source_url);
  if (id === null || !sourceUrl) return null;
  const details = rec(m.media_details);
  const sizes: WpMediaSize[] = Object.values(rec(details.sizes))
    .map(rec)
    .filter((s) => !!str(s.source_url))
    .map((s) => ({
      width: num(s.width),
      height: num(s.height),
      filesize: num(s.filesize),
      mimeType: strOrNull(s.mime_type),
      sourceUrl: str(s.source_url),
    }));
  return {
    id,
    sourceUrl,
    altText: str(m.alt_text),
    mimeType: strOrNull(m.mime_type),
    width: num(details.width),
    height: num(details.height),
    filesize: num(details.filesize),
    sizes,
  };
}

export function pickPost(raw: unknown): WpPost | null {
  const p = rec(raw);
  const id = num(p.id);
  if (id === null || !str(p.slug) || !str(p.link)) return null;
  return {
    id,
    slug: str(p.slug),
    link: str(p.link),
    date: str(p.date),
    dateGmt: str(p.date_gmt),
    modifiedGmt: str(p.modified_gmt),
    titleRendered: rendered(p.title),
    contentRendered: rendered(p.content),
    excerptRendered: rendered(p.excerpt),
    featuredMedia: num(p.featured_media) ?? 0,
    categories: idList(p.categories),
    tags: idList(p.tags),
    yoast: pickYoast(p.yoast_head_json),
  };
}

export function pickTerm(raw: unknown): WpTerm | null {
  const t = rec(raw);
  const id = num(t.id);
  if (id === null || !str(t.slug)) return null;
  return { id, slug: str(t.slug), name: str(t.name), count: num(t.count) ?? 0 };
}

export interface WpClientOptions extends HttpOptions {
  /** Site root, e.g. https://www.example.com */
  baseUrl: string;
  perPage?: number;
  http?: Http;
}

export function createWpClient(options: WpClientOptions) {
  const base = new URL(options.baseUrl);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const http = options.http ?? createHttp(options);
  const perPage = options.perPage ?? 100;
  const log = options.log ?? (() => {});

  async function getJson(route: string, params: Record<string, string>): Promise<{ data: unknown; totalPages: number }> {
    const url = new URL(`${API}/${route}`, base);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await http.request(url.toString(), { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    if (!/json/i.test(res.headers.get('content-type') ?? '')) throw new Error(`Not JSON: ${url}`);
    const totalPages = Number(res.headers.get('x-wp-totalpages'));
    return { data: await res.json(), totalPages: Number.isInteger(totalPages) && totalPages > 0 ? totalPages : 1 };
  }

  async function list(route: string, params: Record<string, string>): Promise<unknown[]> {
    const out: unknown[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data, totalPages } = await getJson(route, { ...params, per_page: String(perPage), page: String(page) });
      if (!Array.isArray(data)) throw new Error(`${route}: expected a list`);
      out.push(...data);
      log(`${route}: page ${page}/${totalPages} (${out.length} so far)`);
      if (page >= totalPages || data.length === 0) break;
    }
    return out;
  }

  async function fetchSnapshot(): Promise<WpSnapshot> {
    const termFields = { _fields: 'id,slug,name,count', orderby: 'id', order: 'asc' };
    const categories = (await list('categories', termFields)).map(pickTerm).filter((t): t is WpTerm => !!t);
    const tags = (await list('tags', termFields)).map(pickTerm).filter((t): t is WpTerm => !!t);

    const rawPosts = await list('posts', { status: 'publish', orderby: 'date', order: 'desc', _embed: 'wp:featuredmedia' });
    const posts: WpPost[] = [];
    const media = new Map<number, WpMedia>();
    for (const raw of rawPosts) {
      const post = pickPost(raw);
      if (!post) throw new Error('posts: an item has no id, slug or link');
      posts.push(post);
      const embedded = rec(rec(raw)._embedded)['wp:featuredmedia'];
      const m = Array.isArray(embedded) ? pickMedia(embedded[0]) : null;
      if (m) media.set(m.id, m);
    }
    // Embeds can be missing (for example when the media item errors); ask for those one by one.
    for (const post of posts) {
      if (!post.featuredMedia || media.has(post.featuredMedia)) continue;
      try {
        const { data } = await getJson(`media/${post.featuredMedia}`, {});
        const m = pickMedia(data);
        if (m) media.set(m.id, m);
      } catch (err) {
        log(`media ${post.featuredMedia} (post ${post.id}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // The descriptions Google and social sites read are in the page itself, not in the API: read each
    // post's page once.
    let described = 0;
    for (const post of posts) {
      try {
        const res = await http.request(post.link, { headers: { accept: 'text/html' }, redirect: 'follow' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const meta = pickPageMeta(await res.text());
        post.metaDescription = meta.description;
        post.ogDescription = meta.ogDescription;
        if (post.metaDescription) described++;
      } catch (err) {
        post.metaDescription = null;
        post.ogDescription = null;
        log(`page of post ${post.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    log(`post pages: ${described} of ${posts.length} have a meta description`);

    return {
      version: 1,
      source: { url: base.toString(), fetchedAt: new Date().toISOString() },
      posts,
      categories,
      tags,
      media: [...media.values()].sort((a, b) => a.id - b.id),
    };
  }

  return { fetchSnapshot, requestCount: http.requestCount };
}

/** Parse and shape-check a saved snapshot (`source.json`). */
export function parseSnapshot(raw: string): WpSnapshot {
  const data = JSON.parse(raw) as Partial<WpSnapshot>;
  if (!data || data.version !== 1 || typeof data.source?.url !== 'string') throw new Error('Not a WordPress import snapshot (version 1).');
  for (const key of ['posts', 'categories', 'tags', 'media'] as const) {
    if (!Array.isArray(data[key])) throw new Error(`Snapshot has no ${key} list.`);
  }
  if (new URL(data.source.url).protocol !== 'https:') throw new Error('Snapshot source URL must be https.');
  return data as WpSnapshot;
}
