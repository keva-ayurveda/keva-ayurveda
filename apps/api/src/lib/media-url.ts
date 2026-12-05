/**
 * Which product image URLs the admin may save.
 *
 * The admin uploads (and imports pasted links) into the store's own `product-media` bucket after
 * checking format and size and compressing to WebP (apps/admin/src/lib/upload.ts); the bucket
 * enforces formats and a size ceiling too (packages/db/sql/02_storage.sql). This check closes the
 * remaining gap: without it a request could store any external link, which skips every check,
 * hotlinks someone else's server and is refused by the storefront's image optimiser.
 *
 * Allowed: URLs under SUPABASE_URL's public product-media path or MEDIA_CDN_URL, plus any URL the
 * product already has (so products imported or seeded with other URLs stay editable).
 */

function mediaBases(): string[] {
  const trim = (v: string | undefined) => (v ?? '').trim().replace(/\/+$/, '');
  const supabase = trim(process.env.SUPABASE_URL);
  const cdn = trim(process.env.MEDIA_CDN_URL);
  return [supabase && `${supabase}/storage/v1/object/public/product-media/`, cdn && `${cdn}/`].filter((b): b is string => !!b);
}

/** True when `raw` points inside one of the store's media locations. `..` segments are resolved first. */
export function isOwnMediaUrl(raw: string, bases: string[] = mediaBases()): boolean {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.username || url.password) return false;
  return bases.some((base) => url.href.startsWith(base));
}

/**
 * The URLs in `urls` that may not be saved: neither in the store's media storage nor already on
 * the product. Empty when no media location is configured (nothing to compare against).
 */
export function foreignMediaUrls(urls: string[], existing: Iterable<string> = [], bases: string[] = mediaBases()): string[] {
  if (bases.length === 0) return [];
  const kept = new Set(Array.from(existing, (u) => u.trim()));
  return urls.map((u) => u.trim()).filter((u) => u && !kept.has(u) && !isOwnMediaUrl(u, bases));
}

export const FOREIGN_MEDIA_ERROR = {
  error: 'media_url_not_allowed',
  message: 'Product images must be uploaded or imported through the admin, so they are checked and compressed.',
} as const;
