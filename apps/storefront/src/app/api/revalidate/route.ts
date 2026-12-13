import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

/*
 * Cache purge endpoint, called by the API after an admin write (apps/api/src/lib/storefront-cache.ts).
 *
 * The caller proves itself with the shared REVALIDATE_SECRET. Only known tags are accepted, so a
 * leaked secret cannot be used to evict arbitrary cache entries. `{ expire: 0 }` drops the cached copy
 * at once: a post an editor just published or corrected must not keep serving the old version.
 */
const ALLOWED = /^(catalog|blog|blog:[a-z0-9-]{1,200}|yoga|yoga:[a-z0-9-]{1,200})$/; // yoga (client module, see YOGA.md)

function secretMatches(given: string | null): boolean {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!secretMatches(request.headers.get("x-revalidate-secret"))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let tags: unknown;
  try {
    tags = ((await request.json()) as { tags?: unknown }).tags;
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > 20) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const accepted = tags.filter((t): t is string => typeof t === "string" && ALLOWED.test(t));
  for (const tag of accepted) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: accepted });
}
