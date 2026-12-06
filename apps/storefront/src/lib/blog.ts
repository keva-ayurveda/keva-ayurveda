import { cacheLife, cacheTag } from "next/cache";
import {
  BLOG_TAG,
  blogPostTag,
  type BlogCategoryPage,
  type BlogCategorySummary,
  type BlogPostDetail,
  type BlogPostList,
  type BlogSlug,
} from "@store/storefront-kit";
import type { BlogSeoSite } from "@/lib/blog-seo";
import { storeApi } from "@/lib/store";
import { site } from "@/content/site";

/*
 * The blog's reads, server-side only. One API call per page: the list, or a post with its related posts.
 *
 * Caching: `'use cache'` with the tags `blog` (everything) and `blog:<slug>` (one post). The API should
 * purge them when a post is saved (revalidateTag through the storefront's revalidate route, the same
 * hook the catalogue uses). Until that exists, and whenever a purge is missed, the 10 minute
 * `revalidate` below bounds how stale a page can be.
 *
 * The blog needs only the API URL, not the shop: it works with NEXT_PUBLIC_STORE_ENABLED off. With no
 * API URL (production before launch) every read is empty and the pages render their empty state.
 */

export const BLOG_ENABLED = !!process.env.NEXT_PUBLIC_API_URL?.trim();
export const BLOG_PER_PAGE = 12;

/** Client reuse 5 min, background refresh after 10 min, dropped after a day without visits. */
const BLOG_CACHE_LIFE = { stale: 300, revalidate: 600, expire: 86400 } as const;

/** Site details for the structured data, read from the storefront config. */
export const blogSeoSite: BlogSeoSite = {
  name: site.name,
  url: site.url,
  description: site.blog.siteDescription,
  author: site.blog.author,
  logo: { url: "/brand/keva-ayurveda-logo.png", width: 371, height: 72 },
};

const isNotFound = (err: unknown) => (err as { status?: number } | null)?.status === 404;

/*
 * One retry path for every blog read. The API rate-limits per caller address, and all of the site's
 * reads come from this server; a brief 429 or 5xx must not turn into a failed page for a visitor or a
 * crawler. Not-found and other 4xx answers are returned at once.
 */
async function withRetry<T>(read: () => Promise<T>): Promise<T> {
  const waits = [500, 1500, 4000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      const transient = status === undefined || status === 429 || status >= 500;
      if (!transient || attempt >= waits.length) throw err;
      await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
    }
  }
}

async function fetchList(page: number): Promise<BlogPostList> {
  "use cache";
  cacheLife(BLOG_CACHE_LIFE);
  cacheTag(BLOG_TAG);
  return withRetry(() => storeApi.blog.list(page, BLOG_PER_PAGE));
}

/** A page of published posts, newest first. Null when the API is not configured or cannot be reached. */
export async function getBlogList(page: number): Promise<BlogPostList | null> {
  if (!BLOG_ENABLED) return null;
  try {
    // A failed read throws out of the cached function, so the failure itself is never cached.
    return await fetchList(page);
  } catch (err) {
    console.error("[blog] list failed", err);
    return null;
  }
}

async function fetchPost(slug: string): Promise<BlogPostDetail | null> {
  "use cache";
  cacheLife(BLOG_CACHE_LIFE);
  cacheTag(BLOG_TAG, blogPostTag(slug));
  try {
    return await withRetry(() => storeApi.blog.get(slug));
  } catch (err) {
    // "No such post" is an answer worth caching; anything else (API down) must not be.
    if (isNotFound(err)) return null;
    throw err;
  }
}

/*
 * generateStaticParams source. Cache Components refuses an empty list at build, so with no API (or no
 * posts yet) it returns one placeholder, which the page turns into a 404.
 */
export const BLOG_PLACEHOLDER_SLUG = "__none__";

/**
 * A published post with its categories, tags and related posts; null when there is no such post.
 * Throws when the API cannot be reached, so an outage is a 5xx (which search engines retry) and never a 404.
 */
export async function getBlogPost(slug: string): Promise<BlogPostDetail | null> {
  if (!BLOG_ENABLED || slug === BLOG_PLACEHOLDER_SLUG || slug.length > 200) return null;
  return fetchPost(slug);
}

async function fetchSlugs(): Promise<BlogSlug[]> {
  "use cache";
  cacheLife(BLOG_CACHE_LIFE);
  cacheTag(BLOG_TAG);
  return withRetry(() => storeApi.blog.slugs());
}

/** Every published slug, for the sitemap and for prerendering. Empty when the API is off or down. */
export async function getBlogSlugs(): Promise<BlogSlug[]> {
  if (!BLOG_ENABLED) return [];
  try {
    return await fetchSlugs();
  } catch (err) {
    console.error("[blog] slugs failed", err);
    return [];
  }
}

// ---------------- Categories and old tag URLs ----------------

async function fetchCategories(): Promise<BlogCategorySummary[]> {
  "use cache";
  cacheLife(BLOG_CACHE_LIFE);
  cacheTag(BLOG_TAG);
  return withRetry(() => storeApi.blog.categories());
}

/** Categories with published posts, for the sitemap and prerendering. Empty when the API is off or down. */
export async function getBlogCategories(): Promise<BlogCategorySummary[]> {
  if (!BLOG_ENABLED) return [];
  try {
    return await fetchCategories();
  } catch (err) {
    console.error("[blog] categories failed", err);
    return [];
  }
}

async function fetchCategory(slug: string, page: number): Promise<BlogCategoryPage | null> {
  "use cache";
  cacheLife(BLOG_CACHE_LIFE);
  cacheTag(BLOG_TAG);
  try {
    return await withRetry(() => storeApi.blog.category(slug, page, BLOG_PER_PAGE));
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/**
 * A category with one page of its posts; null when there is no such category.
 * Throws when the API cannot be reached, so an outage is a 5xx and never a 404 (as getBlogPost).
 */
export async function getBlogCategory(slug: string, page: number): Promise<BlogCategoryPage | null> {
  if (!BLOG_ENABLED || slug === BLOG_PLACEHOLDER_SLUG || slug.length > 200) return null;
  return fetchCategory(slug, page);
}

export async function categoryParams(): Promise<{ slug: string }[]> {
  const slugs = (await getBlogCategories()).map((c) => c.slug);
  return (slugs.length ? slugs : [BLOG_PLACEHOLDER_SLUG]).map((slug) => ({ slug }));
}

async function fetchTagTarget(slug: string): Promise<string | null> {
  "use cache";
  cacheLife(BLOG_CACHE_LIFE);
  cacheTag(BLOG_TAG);
  try {
    return (await withRetry(() => storeApi.blog.tagTarget(slug))).target;
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/**
 * Where an old `/tag/<slug>/` URL goes: `/category/<slug>` or `/blog`; null for a tag that never
 * existed (answered with 410). Throws when the API cannot be reached.
 */
export async function getTagTarget(slug: string): Promise<string | null> {
  if (!BLOG_ENABLED || slug.length > 200) return null;
  return fetchTagTarget(slug);
}

export async function blogParams(): Promise<{ slug: string }[]> {
  const slugs = (await getBlogSlugs()).map((s) => s.slug);
  return (slugs.length ? slugs : [BLOG_PLACEHOLDER_SLUG]).map((slug) => ({ slug }));
}

/*
 * next/image only optimises hosts listed in next.config.ts (`images.remotePatterns`): the Supabase
 * `product-media` bucket and the optional media CDN. A cover stored anywhere else is still shown, just
 * served as it is, so one odd URL cannot break a page.
 */
const SUPABASE_MEDIA = (() => {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/storage/v1/object/public/product-media/` : "";
})();
const MEDIA_CDN = (() => {
  const base = process.env.NEXT_PUBLIC_MEDIA_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/` : "";
})();

export function canOptimiseImage(url: string): boolean {
  if (url.startsWith("/")) return true;
  return (!!SUPABASE_MEDIA && url.startsWith(SUPABASE_MEDIA)) || (!!MEDIA_CDN && url.startsWith(MEDIA_CDN));
}

const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** "23 December 2025", in India time whatever the server's zone. Empty for a date that cannot be read. */
export function formatBlogDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : DATE.format(d);
}
