/**
 * Shared plumbing for the two command-line checks: paths, a small worker pool, and GET with retries.
 * The checks only ever send GET requests. They never write anywhere except the report directory.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const USER_AGENT = 'seo-checks/1.0 (site migration check)';

const HERE = dirname(fileURLToPath(import.meta.url));

/** The redirect file the storefront serves, relative to this package. */
export const DEFAULT_REDIRECTS = resolve(HERE, '../../../../apps/storefront/src/content/redirects.json');

/**
 * Relative paths are taken from the directory the command was typed in. pnpm runs scripts from the package
 * directory but records the original one in INIT_CWD.
 */
export function resolvePath(p: string): string {
  return isAbsolute(p) ? p : resolve(process.env['INIT_CWD'] ?? process.cwd(), p);
}

export function normaliseOrigin(input: string, flag: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(`${flag} must be an origin such as https://staging.example.com (got "${input}")`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`${flag} must be http(s) (got "${input}")`);
  return url.origin;
}

export function parseIntFlag(
  value: string | undefined,
  flag: string,
  opts: { fallback: number; min: number; max: number },
): number {
  if (value === undefined) return opts.fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < opts.min) throw new Error(`${flag} must be a whole number of ${opts.min} or more (got "${value}")`);
  return Math.min(n, opts.max);
}

/** Runs `fn` over `items` with at most `concurrency` in flight. Results keep the input order. */
export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
  onDone?: (done: number, total: number) => void,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let done = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!, i);
      onDone?.(++done, items.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker));
  return results;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export interface GetOptions {
  redirect: 'manual' | 'follow';
  timeoutMs?: number;
  /** Extra attempts after a network error, 429 or 5xx. */
  retries?: number;
  /** Pause before each request, to stay polite to a production server. */
  delayMs?: number;
  wantBody?: boolean;
}

export interface GetResult {
  status: number;
  /** Final URL (differs from the request only with redirect: 'follow'). */
  url: string;
  location: string | null;
  robotsHeader: string | null;
  contentType: string | null;
  body: string;
}

export async function get(url: string, opts: GetOptions): Promise<GetResult> {
  const retries = opts.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(1000 * attempt);
    if (opts.delayMs) await sleep(opts.delayMs);
    try {
      const res = await fetch(url, {
        method: 'GET',
        redirect: opts.redirect,
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await res.body?.cancel();
        continue;
      }
      let body = '';
      if (opts.wantBody) body = await res.text();
      else await res.body?.cancel();
      return {
        status: res.status,
        url: res.url || url,
        location: res.headers.get('location'),
        robotsHeader: res.headers.get('x-robots-tag'),
        contentType: res.headers.get('content-type'),
        body,
      };
    } catch (err) {
      lastError = err;
    }
  }
  const cause = lastError instanceof Error ? (lastError.cause instanceof Error ? lastError.cause.message : lastError.message) : String(lastError);
  throw new Error(cause);
}

export async function writeReports(outDir: string, files: Record<string, string>): Promise<string[]> {
  await mkdir(outDir, { recursive: true });
  const written: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    const path = resolve(outDir, name);
    await writeFile(path, content, 'utf8');
    written.push(path);
  }
  return written;
}

export function truncate(value: string, max = 160): string {
  const chars = [...value];
  return chars.length <= max ? value : `${chars.slice(0, max).join('')}… (+${chars.length - max} chars)`;
}

/** Makes a value safe inside a Markdown table cell or inline code span. */
export const mdCell = (value: string): string => value.replace(/\|/g, '\\|').replace(/`/g, "'").replace(/\s+/g, ' ');
