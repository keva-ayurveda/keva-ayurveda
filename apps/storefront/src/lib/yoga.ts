import { cacheLife, cacheTag } from "next/cache";
import { YOGA_TAG, type YogaCatalog, type YogaCourse, type YogaSlug } from "@store/storefront-kit";
import { storeApi } from "@/lib/store";

/*
 * Yoga courses: the storefront's public reads, server-side only (see YOGA.md).
 *
 * Everything sits behind the `yoga_courses` feature flag, read from GET /v1/features. With the flag
 * off, with no API address, or when the API cannot be reached, `getYogaEnabled()` is false and the
 * pages answer 404, the nav keeps its old link and the sitemap lists nothing.
 *
 * Caching: `'use cache'` with the tag `yoga` (everything) and `yoga:<slug>` (one course), as the blog
 * does. A failed read throws out of the cached function, so a failure itself is never cached.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL?.trim() ?? "";

/** The feature key declared in packages/core/src/feature-flags.ts. */
const FLAG = "yoga_courses";

/**
 * `yoga_courses` flag read, which the root layout (so every page) waits for: the blog's life, client reuse 5 min,
 * refresh after 10 min, dropped after a day without visits. A page takes the shortest life of the cached reads it
 * makes, so a shorter life here would shorten the cache of every page on the site, flag on or off.
 * After the `yoga_courses` flag is flipped, purge cache tag `yoga` (POST /api/revalidate with tags ["yoga"]) or
 * redeploy the storefront; otherwise the change can take up to 10 minutes to show. Not yet verified against a live API.
 */
const FLAG_CACHE_LIFE = { stale: 300, revalidate: 600, expire: 86400 } as const;
/** `yoga_payments` flag read, used by the course page only (never the root layout or header): as before. */
const PAYMENTS_FLAG_CACHE_LIFE = { stale: 30, revalidate: 60, expire: 300 } as const;
/** Catalogue reads: client reuse 5 min, refresh after 10 min, dropped after a day without visits. */
const YOGA_CACHE_LIFE = { stale: 300, revalidate: 600, expire: 86400 } as const;

const FLAG_TIMEOUT_MS = 2000;

export const yogaCourseTag = (slug: string) => `yoga:${slug}`;

const isNotFound = (err: unknown) => (err as { status?: number } | null)?.status === 404;

/**
 * Gives up on a slow read by rejecting. It is used INSIDE the cached functions below, never around them: a page may
 * only wait for cached data, and a timer racing a cached read from outside counts as uncached data, which Next
 * reports as a blocking route on every page (the root layout reads the flag). A rejection is not cached.
 */
function withTimeout<T>(read: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms);
  });
  return Promise.race([read, timeout]).finally(() => clearTimeout(timer));
}

async function fetchFlag(): Promise<boolean> {
  "use cache";
  cacheLife(FLAG_CACHE_LIFE);
  cacheTag(YOGA_TAG);
  // A slow API must not stall every page (the root layout waits for this): give up after 2 s.
  const features = await withTimeout(storeApi.features(), FLAG_TIMEOUT_MS);
  return features[FLAG] === true;
}

/** Is the yoga module switched on? False on any error or timeout, and when no API address is set. */
export async function getYogaEnabled(): Promise<boolean> {
  if (!API_URL) return false;
  try {
    return await fetchFlag();
  } catch (err) {
    console.error("[yoga] feature flag read failed", err);
    return false;
  }
}

/** The payments flag, so the course page can say "Enrolment opens soon" without a click. The API still decides. */
async function fetchPaymentsFlag(): Promise<boolean> {
  "use cache";
  cacheLife(PAYMENTS_FLAG_CACHE_LIFE);
  cacheTag(YOGA_TAG);
  const features = await withTimeout(storeApi.features(), FLAG_TIMEOUT_MS);
  return features["yoga_payments"] === true;
}

/** True when payments are on. On any error or timeout: true, because the enrol call itself answers 404 when off. */
export async function getYogaPaymentsEnabled(): Promise<boolean> {
  if (!API_URL) return false;
  try {
    return await fetchPaymentsFlag();
  } catch {
    return true;
  }
}

async function fetchCatalog(): Promise<YogaCatalog | null> {
  "use cache";
  cacheLife(YOGA_CACHE_LIFE);
  cacheTag(YOGA_TAG);
  try {
    return await storeApi.yoga.catalog();
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/**
 * Categories with their courses; null when the module is off or there is no API.
 * Throws when the API cannot be reached, so an outage never becomes a static 200 page (the previous good page is kept).
 */
export async function getYogaCatalog(): Promise<YogaCatalog | null> {
  if (!API_URL) return null;
  return fetchCatalog();
}

/** Placeholder for generateStaticParams: Cache Components refuses an empty list; the page turns it into a 404. */
export const YOGA_PLACEHOLDER_SLUG = "__none__";

async function fetchCourse(slug: string): Promise<YogaCourse | null> {
  "use cache";
  cacheLife(YOGA_CACHE_LIFE);
  cacheTag(YOGA_TAG, yogaCourseTag(slug));
  try {
    return await storeApi.yoga.course(slug);
  } catch (err) {
    // "No such course" (or the module is off) is an answer worth caching; an outage must not be.
    if (isNotFound(err)) return null;
    throw err;
  }
}

/**
 * One visible course; null when there is none or the module is off.
 * Throws when the API cannot be reached, so an outage is a 5xx and never a 404.
 */
export async function getYogaCourse(slug: string): Promise<YogaCourse | null> {
  if (!API_URL || slug === YOGA_PLACEHOLDER_SLUG || slug.length > 200) return null;
  return fetchCourse(slug);
}

async function fetchSlugs(): Promise<YogaSlug[]> {
  "use cache";
  cacheLife(YOGA_CACHE_LIFE);
  cacheTag(YOGA_TAG);
  try {
    return await storeApi.yoga.slugs();
  } catch (err) {
    if (isNotFound(err)) return [];
    throw err;
  }
}

/** Every visible course slug, for the sitemap and prerendering. Empty when off, without an API, or down. */
export async function getYogaSlugs(): Promise<YogaSlug[]> {
  if (!API_URL) return [];
  try {
    return await fetchSlugs();
  } catch (err) {
    console.error("[yoga] slugs failed", err);
    return [];
  }
}

export async function yogaParams(): Promise<{ slug: string }[]> {
  const slugs = (await getYogaSlugs()).map((s) => s.slug);
  return (slugs.length ? slugs : [YOGA_PLACEHOLDER_SLUG]).map((slug) => ({ slug }));
}
