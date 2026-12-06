/**
 * Redirect checking: building the list of URLs to test and judging each status chain.
 * Everything here is pure except `followChain`, which takes its fetch as an argument.
 */

export interface RedirectEntry {
  from: string;
  to: string;
}

export interface Hop {
  url: string;
  /** 0 when the request itself failed. */
  status: number;
  location: string | null;
  error?: string;
}

/** One request per call, redirects NOT followed. */
export type FetchHop = (url: string) => Promise<{ status: number; location: string | null }>;

/**
 * mapped   an entry of redirects.json (tested with and without a trailing slash)
 * pattern  an old list / tag / category-paging / author / feed URL with a fixed target (patternTarget)
 * observe  a URL from --urls or --priority with no known mapping: its chain is recorded, never judged
 */
export type CaseKind = 'mapped' | 'pattern' | 'observe';

export interface RedirectCase {
  /** Path (and query) requested on the new site. */
  path: string;
  kind: CaseKind;
  /** Expected new path; null for `observe`. */
  expected: string | null;
  priority: boolean;
}

export interface CaseResult extends RedirectCase {
  url: string;
  chain: Hop[];
  pass: boolean;
  reason: string;
  notes: string[];
}

export const BLOG_INDEX = '/blog';
export const MAX_HOPS = 6;

/** Expected target of a tag URL: decided by the API from the database, so only its shape is checked. */
export const TAG_TARGET = '/category/<closest> or /blog';
const TAG_TARGET_RE = /^\/(?:category\/[a-z0-9]+(?:-[a-z0-9]+)*|blog)$/;

/**
 * Where an old WordPress URL with no page of its own must go. Mirrors the "Rules for the rest" table in
 * the plan. Category archives themselves (/category/<slug>) keep their path, so they are not patterns.
 */
export function patternTarget(path: string): string | null {
  const p = stripTrailingSlash(path.split(/[?#]/)[0] ?? '');
  if (/^\/blogs(?:\/\d+|\/page\/\d+)?$/.test(p) || /^\/(?:feed|category|tag)$/.test(p)) return BLOG_INDEX;
  if (/^\/author(?:\/.*)?$/.test(p)) return '/about-us';
  const paged = /^\/category\/([a-z0-9-]+)\/page\/(\d+)$/.exec(p);
  if (paged) return Number(paged[2]) > 1 ? `/category/${paged[1]}?page=${Number(paged[2])}` : `/category/${paged[1]}`;
  const feed = /^\/category\/([a-z0-9-]+)\/feed$/.exec(p);
  if (feed) return `/category/${feed[1]}`;
  if (/^\/tag\/./.test(p)) return TAG_TARGET;
  return null;
}

/** Built-in samples of each pattern; each is tested with and without a trailing slash. */
export const PATTERN_SAMPLES = [
  '/blogs',
  '/blogs/2',
  '/blogs/page/2',
  '/category/ayurveda/page/2',
  '/tag/ayurveda',
  '/author/kevateam',
  '/feed',
];

export const stripTrailingSlash = (path: string): string => (path.length > 1 ? path.replace(/\/+$/, '') : path);

export function matchesPattern(path: string): boolean {
  return patternTarget(path) !== null;
}

/** Accepts a full URL or a path; returns path + query. null for blank lines, comments and junk. */
export function toPath(line: string): string | null {
  const s = line.trim();
  if (!s || s.startsWith('#')) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return u.pathname + u.search;
    } catch {
      return null;
    }
  }
  return s.startsWith('/') ? s : null;
}

export function parseUrlList(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const p = toPath(line);
    if (p !== null && !out.includes(p)) out.push(p);
  }
  return out;
}

/** Shape and consistency problems in redirects.json. Any of these fails the run. */
export function validateEntries(raw: unknown): { entries: RedirectEntry[]; problems: string[] } {
  const problems: string[] = [];
  const entries: RedirectEntry[] = [];
  if (!Array.isArray(raw)) return { entries, problems: ['redirects file is not a JSON array'] };
  const seen = new Map<string, string>();
  raw.forEach((item: unknown, i) => {
    const rec = item as { from?: unknown; to?: unknown } | null;
    if (!rec || typeof rec.from !== 'string' || typeof rec.to !== 'string') {
      problems.push(`entry ${i}: must be { "from": string, "to": string }`);
      return;
    }
    const { from, to } = rec;
    if (!from.startsWith('/') || from.startsWith('//')) problems.push(`entry ${i}: "from" must be a path with no host (${from})`);
    else if (from.length > 1 && from.endsWith('/')) problems.push(`entry ${i}: "from" must not end in "/" (${from})`);
    if (!/^\/blog\/[^/?#]+$/.test(to)) problems.push(`entry ${i}: "to" must be /blog/<slug> with no trailing slash (${to})`);
    const prev = seen.get(from);
    if (prev !== undefined) {
      problems.push(`entry ${i}: duplicate "from" ${from}${prev === to ? '' : ` with a different target (${prev} vs ${to})`}`);
      return;
    }
    seen.set(from, to);
    entries.push({ from, to });
  });
  for (const e of entries) {
    if (seen.has(e.to)) problems.push(`"${e.from}" points at ${e.to}, which is itself redirected: that is two hops`);
  }
  return { entries, problems };
}

/**
 * The full test list, priority paths first (in the order of the priority file).
 * A path from --urls / --priority that is a known mapping or pattern is judged like one; any other is `observe`.
 */
export function buildCases(entries: RedirectEntry[], extraPaths: string[] = [], priorityPaths: string[] = []): RedirectCase[] {
  const map = new Map(entries.map((e) => [e.from, e.to]));
  const priorityRank = new Map<string, number>();
  priorityPaths.forEach((p, i) => {
    const key = stripTrailingSlash(p);
    if (!priorityRank.has(key)) priorityRank.set(key, i);
  });

  const cases = new Map<string, RedirectCase>();
  const add = (path: string, kind: CaseKind, expected: string | null): void => {
    if (cases.has(path)) return;
    cases.set(path, { path, kind, expected, priority: priorityRank.has(stripTrailingSlash(path)) });
  };
  const withBothSlashes = (path: string): string[] => {
    const bare = stripTrailingSlash(path);
    return bare === '/' ? ['/'] : [`${bare}/`, bare];
  };

  for (const e of entries) for (const p of withBothSlashes(e.from)) add(p, 'mapped', e.to);
  for (const s of PATTERN_SAMPLES) for (const p of withBothSlashes(s)) add(p, 'pattern', patternTarget(s));
  for (const p of [...priorityPaths, ...extraPaths]) {
    const bare = stripTrailingSlash(p);
    const target = map.get(bare);
    if (target !== undefined) for (const v of withBothSlashes(bare)) add(v, 'mapped', target);
    else if (matchesPattern(p)) add(p, 'pattern', patternTarget(p));
    else add(p, 'observe', null);
  }

  const list = [...cases.values()];
  const rank = (c: RedirectCase): number => priorityRank.get(stripTrailingSlash(c.path)) ?? Number.MAX_SAFE_INTEGER;
  return list
    .map((c, i) => ({ c, i }))
    .sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i)
    .map(({ c }) => c);
}

/** Requests `startUrl` and follows Location headers by hand, recording every hop. */
export async function followChain(startUrl: string, fetchHop: FetchHop, maxHops = MAX_HOPS): Promise<Hop[]> {
  const chain: Hop[] = [];
  let url = startUrl;
  for (let i = 0; i < maxHops; i++) {
    let res: { status: number; location: string | null };
    try {
      res = await fetchHop(url);
    } catch (err) {
      chain.push({ url, status: 0, location: null, error: err instanceof Error ? err.message : String(err) });
      break;
    }
    chain.push({ url, status: res.status, location: res.location });
    if (res.status < 300 || res.status >= 400 || !res.location) break;
    try {
      url = new URL(res.location, url).toString();
    } catch {
      break;
    }
  }
  return chain;
}

const isRedirect = (status: number): boolean => status >= 300 && status < 400;

/** True when the hop only removes (or adds) a trailing slash on the same origin, same path, same query. */
export function isSlashNormalisation(hop: Hop): boolean {
  if (!hop.location) return false;
  try {
    const from = new URL(hop.url);
    const to = new URL(hop.location, hop.url);
    return (
      from.origin === to.origin &&
      from.search === to.search &&
      from.pathname !== to.pathname &&
      stripTrailingSlash(from.pathname) === stripTrailingSlash(to.pathname)
    );
  } catch {
    return false;
  }
}

export const describeChain = (chain: Hop[]): string =>
  chain
    .map((h) => (h.status === 0 ? `ERROR ${h.error ?? ''}`.trim() : h.location ? `${h.status} → ${h.location}` : String(h.status)))
    .join('  ⇒  ');

/**
 * Judges one chain.
 *
 * A mapped or pattern URL passes only if:
 *   1. the first response is a 301 (a 308 or 302 is a failure here: 308 is accepted ONLY as the pure
 *      trailing-slash normalisation of a path that has no mapping, i.e. on `observe` URLs);
 *   2. its Location resolves to the expected path on the same origin as the base;
 *   3. that target answers 200 directly, with no further redirect.
 * So the chain is exactly: 301 → 200.
 *
 * An `observe` URL always "passes": it is only recorded, with a note describing what happened.
 */
export function evaluateChain(testCase: RedirectCase, chain: Hop[], base: string): { pass: boolean; reason: string; notes: string[] } {
  const notes: string[] = [];
  const first = chain[0];
  const last = chain[chain.length - 1];
  const baseOrigin = new URL(base).origin;

  if (testCase.kind === 'observe') {
    if (!first || !last) return { pass: true, reason: 'not requested', notes };
    if (first.status === 0) return { pass: true, reason: `recorded only: request failed (${first.error ?? 'error'})`, notes };
    if (first.status === 308 && isSlashNormalisation(first)) {
      notes.push('308 used for trailing-slash normalisation of a path with no mapping: acceptable');
    } else if (isRedirect(first.status)) {
      notes.push(`redirects with ${first.status} although no mapping is known for this path`);
    }
    if (chain.length > 2) notes.push(`${chain.length - 1} hops`);
    return { pass: true, reason: `recorded only: ends in ${last.status === 0 ? 'an error' : last.status}`, notes };
  }

  const expected = testCase.expected ?? '';
  if (!first || !last) return { pass: false, reason: 'no response recorded', notes };
  if (first.status === 0) return { pass: false, reason: `request failed: ${first.error ?? 'error'}`, notes };

  if (first.status !== 301) {
    if (first.status === 308 && isSlashNormalisation(first)) {
      return {
        pass: false,
        reason:
          '308 trailing-slash redirect fired before the redirect lookup, so this URL takes two hops ' +
          '(308 is only acceptable for paths with no mapping; check skipTrailingSlashRedirect and the proxy order)',
        notes,
      };
    }
    if (isRedirect(first.status)) {
      return { pass: false, reason: `first response is ${first.status}, must be 301 (permanent)`, notes };
    }
    return { pass: false, reason: `no redirect: got ${first.status}, expected 301 to ${expected}`, notes };
  }

  if (!first.location) return { pass: false, reason: '301 without a Location header', notes };
  let target: URL;
  try {
    target = new URL(first.location, first.url);
  } catch {
    return { pass: false, reason: `Location is not a valid URL: ${first.location}`, notes };
  }
  if (target.origin !== baseOrigin) {
    return { pass: false, reason: `Location leaves the site: ${target.origin} (expected ${baseOrigin})`, notes };
  }
  const got = target.pathname + target.search + target.hash;
  const matches = expected === TAG_TARGET ? TAG_TARGET_RE.test(got) : got === expected;
  if (!matches) {
    return { pass: false, reason: `301 goes to ${got}, expected ${expected}`, notes };
  }

  const second = chain[1];
  if (!second) return { pass: false, reason: 'target was not requested', notes };
  if (second.status === 0) return { pass: false, reason: `target request failed: ${second.error ?? 'error'}`, notes };
  if (isRedirect(second.status)) {
    return {
      pass: false,
      reason: `target ${expected} redirects again (${second.status} → ${second.location ?? '?'}): more than one hop`,
      notes,
    };
  }
  if (second.status !== 200) return { pass: false, reason: `target ${expected} returns ${second.status}, expected 200`, notes };
  return { pass: true, reason: `301 → ${expected} → 200`, notes };
}

export interface RedirectSummary {
  total: number;
  passed: number;
  failed: number;
  observed: number;
  mapped: { total: number; failed: number };
  pattern: { total: number; failed: number };
  priority: { total: number; failed: number };
  /** Priority paths with no mapping and no pattern: probably missing from redirects.json. */
  unmappedPriority: string[];
}

export function summarise(results: CaseResult[]): RedirectSummary {
  const judged = results.filter((r) => r.kind !== 'observe');
  const count = (list: CaseResult[]): { total: number; failed: number } => ({
    total: list.length,
    failed: list.filter((r) => !r.pass).length,
  });
  return {
    total: results.length,
    passed: judged.filter((r) => r.pass).length,
    failed: judged.filter((r) => !r.pass).length,
    observed: results.length - judged.length,
    mapped: count(judged.filter((r) => r.kind === 'mapped')),
    pattern: count(judged.filter((r) => r.kind === 'pattern')),
    priority: count(judged.filter((r) => r.priority)),
    unmappedPriority: results.filter((r) => r.kind === 'observe' && r.priority).map((r) => r.path),
  };
}
