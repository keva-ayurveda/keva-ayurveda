/**
 * How many pages the blog list has, for src/proxy.ts: a `?page=` past the end is sent to /blog with
 * a real HTTP redirect before the page starts streaming (the page's own check can only redirect in
 * the browser by then). Kept in memory for a minute, so the API is asked at most once a minute per
 * server instance. Returns null when the API cannot say; the request then goes through as usual.
 */
const TTL_MS = 60_000;
const TIMEOUT_MS = 1_500;
const PER_PAGE = 12; // BLOG_PER_PAGE in src/lib/blog.ts; not imported so the proxy bundle stays small

let cached: { pageCount: number; at: number } | null = null;

export async function blogPageCount(now = Date.now()): Promise<number | null> {
  if (cached && now - cached.at < TTL_MS) return cached.pageCount;
  const api = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (!api) return null;
  try {
    const res = await fetch(`${api}/v1/blog/posts?page=1&perPage=${PER_PAGE}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return cached?.pageCount ?? null;
    const pageCount = Number(((await res.json()) as { pageCount?: unknown }).pageCount);
    if (!Number.isInteger(pageCount) || pageCount < 0) return cached?.pageCount ?? null;
    cached = { pageCount, at: now };
    return pageCount;
  } catch {
    return cached?.pageCount ?? null;
  }
}
