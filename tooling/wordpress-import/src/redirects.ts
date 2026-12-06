/**
 * The redirect file (`apps/storefront/src/content/redirects.json`): exact old path → new path.
 *
 * Form of `from` and `to`: a path with no host, no query and no trailing slash, DECODED (a
 * percent-encoded slug such as `%f0%9f%8c%bf-x` is written as `🌿-x`). The storefront proxy decodes
 * the request path and strips the trailing slash before looking it up, so both `/2026/01/02/x/`
 * and `/2026/01/02/x` match one entry.
 */
import type { Http } from './client';
import { decodePath } from './map';
import type { MappedPost, OldUrlCheck } from './types';

export interface Redirect {
  from: string;
  to: string;
}

/** Entries this importer owns: WordPress post URLs, which always start with /YYYY/MM/DD/. */
const DATED = /^\/\d{4}\/\d{2}\/\d{2}\//;
const MAX_HOPS = 5;

export interface RedirectBuild {
  redirects: Redirect[];
  /** One per post. */
  posts: number;
  /** Old URLs WordPress sends to a current post: by a 301, or by serving the post with a canonical link. */
  renamed: Redirect[];
  /** How many of `renamed` come from a canonical link (WordPress answers 200 there today, not 301). */
  renamedByCanonical: number;
  /** Entries already in the file that are not WordPress post URLs; kept as they are. */
  kept: number;
}

export function buildRedirects(posts: MappedPost[], checks: OldUrlCheck[] = [], existing: Redirect[] = []): RedirectBuild {
  const byFrom = new Map<string, string>();
  const slugByLegacyPath = new Map(posts.map((p) => [p.legacyPath, p.slug]));

  const kept = existing.filter((r) => !DATED.test(r.from));
  for (const r of kept) byFrom.set(r.from, r.to);

  const renamed: Redirect[] = [];
  let renamedByCanonical = 0;
  for (const check of checks) {
    if (slugByLegacyPath.has(check.path) || byFrom.has(check.path)) continue;
    const viaRedirect = check.targetPath ? slugByLegacyPath.get(check.targetPath) : undefined;
    const slug = viaRedirect ?? (check.canonicalPath ? slugByLegacyPath.get(check.canonicalPath) : undefined);
    if (!slug) continue;
    if (!viaRedirect) renamedByCanonical++;
    byFrom.set(check.path, `/blog/${slug}`);
    renamed.push({ from: check.path, to: `/blog/${slug}` });
  }
  for (const p of posts) byFrom.set(p.legacyPath, `/blog/${p.slug}`);

  const redirects = [...byFrom].map(([from, to]) => ({ from, to })).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  renamed.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return { redirects, posts: posts.length, renamed, renamedByCanonical, kept: kept.length };
}

/** Old path (decoded, no trailing slash) → the current post's legacy path, for link rewriting. */
export function renamedPaths(checks: OldUrlCheck[] = []): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of checks) {
    const target = c.targetPath ?? c.canonicalPath;
    if (target) out.set(c.path, target);
  }
  return out;
}

export function parseRedirectFile(raw: string): Redirect[] {
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('The redirect file is not a JSON array.');
  return data.map((r, i) => {
    const from = (r as Redirect | null)?.from;
    const to = (r as Redirect | null)?.to;
    if (typeof from !== 'string' || typeof to !== 'string') throw new Error(`Redirect file entry ${i} needs string "from" and "to".`);
    return { from, to };
  });
}

export function redirectsToJson(redirects: Redirect[]): string {
  return `${JSON.stringify(redirects, null, 2)}\n`;
}

/**
 * Read a list of old URLs, one per line. The file is untrusted: a line is used only if it parses
 * as an http(s) URL on the site's own host; everything else is returned in `rejected`.
 */
export function parseOldUrlLines(text: string, hosts: Set<string>): { urls: URL[]; rejected: string[] } {
  const urls: URL[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const value = line.trim();
    if (!value) continue;
    let url: URL | null = null;
    try {
      url = new URL(value);
    } catch {
      url = null;
    }
    if (!url || !/^https?:$/.test(url.protocol) || !hosts.has(url.hostname.toLowerCase()) || url.username || url.password) {
      rejected.push(value.slice(0, 200));
      continue;
    }
    const key = decodePath(url.pathname);
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push(url);
  }
  return { urls, rejected };
}

/** Decoded path of the page's rel=canonical when it is on this site; null otherwise. */
export function canonicalPathOf(html: string, hosts: Set<string>): string | null {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?canonical["']?/i.test(tag)) continue;
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const value = href?.[1] ?? href?.[2];
    if (!value) return null;
    try {
      const url = new URL(value.replace(/&amp;/g, '&'));
      return hosts.has(url.hostname.toLowerCase()) ? decodePath(url.pathname) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Ask WordPress where each old URL goes, without following redirects automatically. Requests go
 * only to `origin` (the site being imported); a redirect that leaves the site ends the check.
 * `targetPath` is set only when the chain starts with a permanent redirect and ends on a 200 page.
 * When the URL ends on a 200 page that is not a known post path (`postPaths`), the page is read
 * once for its canonical link (`canonicalPath`).
 */
export async function checkOldUrls(
  urls: URL[],
  origin: string,
  hosts: Set<string>,
  postPaths: Set<string>,
  http: Http,
  log: (m: string) => void = () => {},
): Promise<OldUrlCheck[]> {
  const out: OldUrlCheck[] = [];
  for (const given of urls) {
    const path = decodePath(given.pathname);
    let current = new URL(given.pathname + given.search, origin);
    let first = 0;
    let targetPath: string | null = null;
    let canonicalPath: string | null = null;
    let hops = 0;
    try {
      for (;;) {
        let res = await http.request(current.toString(), { method: 'HEAD', redirect: 'manual' });
        if (res.status === 405 || res.status === 501) res = await http.request(current.toString(), { method: 'GET', redirect: 'manual' });
        await res.body?.cancel().catch(() => {});
        if (!first) first = res.status;
        const location = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && location && hops < MAX_HOPS) {
          const next = new URL(location, current);
          if (!hosts.has(next.hostname.toLowerCase())) break;
          current = new URL(next.pathname + next.search, origin);
          hops++;
          continue;
        }
        if (res.status === 200 && hops > 0 && (first === 301 || first === 308)) {
          const final = decodePath(current.pathname);
          if (final !== path) targetPath = final;
        }
        if (res.status === 200 && !postPaths.has(targetPath ?? path)) {
          const page = await http.request(current.toString(), { method: 'GET', redirect: 'manual' });
          const canonical = page.status === 200 ? canonicalPathOf(await page.text(), hosts) : null;
          if (page.status !== 200) await page.body?.cancel().catch(() => {});
          if (canonical && canonical !== path) canonicalPath = canonical;
        }
        break;
      }
    } catch (err) {
      log(`${given.pathname}: ${err instanceof Error ? err.message : String(err)}`);
    }
    out.push({ url: given.toString(), path, status: first, targetPath, hops, canonicalPath });
  }
  return out;
}
