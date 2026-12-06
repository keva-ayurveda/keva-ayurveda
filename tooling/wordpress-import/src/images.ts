/**
 * Images: which ones a post needs, where they go in the store's media storage, and the upload.
 *
 * Target: the public `product-media` bucket (the only bucket the API's media-URL check accepts,
 * apps/api/src/lib/media-url.ts), in `blogs/`, named `<year>-<month>-<file>.webp`. The object path is
 * derived from the WordPress URL, so a re-run finds the same object and skips it.
 *
 * Every image is converted to WebP before upload (at most 1600 px wide, quality 82), like images
 * uploaded through the admin. That keeps pages light and brings WordPress's multi-megabyte PNGs under
 * the bucket's 2 MB limit (packages/db/sql/02_storage.sql), so the original is always the source.
 *
 * Planning is pure. `createStorage().ensure()` is the only code that writes, and the CLI calls it
 * only under `--apply`.
 */
import { createHash } from 'node:crypto';
import { decodeEntities } from '@store/db/html';
import type { Http } from './client';
import type { MappedPost, WpMedia } from './types';

export const BUCKET = 'product-media';
export const MAX_BYTES = 2 * 1024 * 1024;
const PREFIX = 'blogs';
/** Originals are converted before upload, so the download may be much larger than the bucket limit. */
export const MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024;
export const WEBP_MAX_WIDTH = 1600;
export const WEBP_QUALITY = 82;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

export interface ImagePlan {
  /** URL as it appears in WordPress (cover image or body `src`). */
  sourceUrl: string;
  kind: 'featured' | 'body';
  /** Slugs of the posts that use it. */
  posts: string[];
  objectPath: string;
  /** URLs to try in order: the original, then smaller renditions when the original may be too heavy. */
  candidates: string[];
  /** Size of the first candidate when known. */
  bytes: number | null;
  /** Why it may not upload, when known before trying. */
  problem: string | null;
  /** Anything a reviewer should know, e.g. a smaller rendition stands in for a heavy original. */
  note: string | null;
}

export interface ExternalImage {
  url: string;
  post: string;
}

/**
 * `blogs/2026-12-file.webp` for an uploads URL; a hashed name elsewhere. Stable for a given URL.
 * One flat folder, like `products/`; WordPress's year and month go into the file name, which keeps
 * two files with the same name from different months apart.
 */
export function objectPathFor(sourceUrl: string): string {
  const url = new URL(sourceUrl);
  const hash = createHash('sha1').update(url.origin + url.pathname).digest('hex').slice(0, 10);
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    decoded = url.pathname;
  }
  const clean = (seg: string) => seg.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '') || 'x';
  const uploads = /\/wp-content\/uploads\/(.+)$/.exec(decoded);
  const segments = (uploads ? uploads[1]! : `misc/${decoded.split('/').pop() ?? ''}`).split('/').filter(Boolean);
  const cleaned = segments.map(clean);
  const changed = !uploads || cleaned.join('/') !== segments.join('/');
  if (changed) {
    const file = cleaned.pop() ?? 'image';
    const dot = file.lastIndexOf('.');
    cleaned.push(dot > 0 ? `${file.slice(0, dot)}-${hash}${file.slice(dot)}` : `${file}-${hash}`);
  }
  // The source extension goes into the name (`photo-png.webp`), so `photo.png` and `photo.jpg` cannot collide.
  const last = cleaned.pop() ?? 'image';
  cleaned.push(`${last.replace(/\.([A-Za-z0-9]+)$/, (_, ext: string) => (ext.toLowerCase() === 'webp' ? '' : `-${ext.toLowerCase()}`))}.webp`);
  return `${PREFIX}/${cleaned.join('-')}`;
}

/** Convert any accepted image to WebP, no wider than WEBP_MAX_WIDTH. */
export async function toWebp(data: ArrayBuffer): Promise<Uint8Array> {
  const { default: sharp } = await import('sharp');
  return sharp(Buffer.from(data), { animated: false })
    .rotate()
    .resize({ width: WEBP_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

/** The original first; when it is known to be too heavy (or of unknown size), smaller renditions follow, widest first. */
export function candidatesFor(media: WpMedia, maxBytes = MAX_BYTES): string[] {
  const fits = media.filesize !== null && media.filesize <= maxBytes;
  if (fits) return [media.sourceUrl];
  const smaller = media.sizes
    .filter((s) => s.sourceUrl !== media.sourceUrl && (s.filesize === null || s.filesize <= maxBytes))
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))
    .map((s) => s.sourceUrl);
  const tooHeavy = media.filesize !== null && media.filesize > maxBytes;
  return tooHeavy ? [...smaller, media.sourceUrl] : [media.sourceUrl, ...smaller];
}

const IMG_SRC = /(<img\b[^>]*?\ssrc=")([^"]*)(")/g;

function isUpload(url: URL, hosts: Set<string>): boolean {
  return hosts.has(url.hostname.toLowerCase()) && url.pathname.includes('/wp-content/');
}

/** Every image the posts need from WordPress, deduplicated by URL, plus body images hosted elsewhere. */
export function planImages(posts: MappedPost[], media: WpMedia[], hosts: Set<string>): { images: ImagePlan[]; external: ExternalImage[] } {
  const mediaByUrl = new Map(media.map((m) => [m.sourceUrl, m]));
  const byUrl = new Map<string, ImagePlan>();
  const external: ExternalImage[] = [];

  const add = (sourceUrl: string, kind: ImagePlan['kind'], slug: string) => {
    const known = byUrl.get(sourceUrl);
    if (known) {
      if (!known.posts.includes(slug)) known.posts.push(slug);
      return;
    }
    const m = mediaByUrl.get(sourceUrl);
    const candidates = m ? candidatesFor(m) : [sourceUrl];
    const first = candidates[0]!;
    const bytes = m ? (first === m.sourceUrl ? m.filesize : (m.sizes.find((s) => s.sourceUrl === first)?.filesize ?? null)) : null;
    const ext = /\.([a-z0-9]+)$/i.exec(new URL(sourceUrl).pathname)?.[1]?.toLowerCase();
    const problem = ext && !['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(ext) ? `.${ext} is not accepted by the bucket` : null;
    const note =
      m && first !== m.sourceUrl
        ? `original is ${((m.filesize ?? 0) / 1048576).toFixed(1)} MB; converted to WebP to fit the 2 MB limit`
        : null;
    byUrl.set(sourceUrl, { sourceUrl, kind, posts: [slug], objectPath: objectPathFor(sourceUrl), candidates, bytes, problem, note });
  };

  for (const post of posts) {
    if (post.coverImage) {
      let url: URL | null = null;
      try {
        url = new URL(post.coverImage);
      } catch {
        url = null;
      }
      if (url && isUpload(url, hosts)) add(post.coverImage, 'featured', post.slug);
    }
    for (const m of post.body.matchAll(IMG_SRC)) {
      const src = decodeEntities(m[2]!);
      let url: URL;
      try {
        url = new URL(src);
      } catch {
        continue;
      }
      if (isUpload(url, hosts)) add(src, 'body', post.slug);
      else external.push({ url: src, post: post.slug });
    }
  }
  return { images: [...byUrl.values()], external };
}

const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Swap WordPress image URLs for their new URLs in a post's cover and body. URLs not in the map stay. */
export function applyImageUrls(post: MappedPost, newUrlBySource: Map<string, string>): MappedPost {
  const body = post.body.replace(IMG_SRC, (whole, pre: string, value: string, end: string) => {
    const next = newUrlBySource.get(decodeEntities(value));
    return next ? `${pre}${escapeAttr(next)}${end}` : whole;
  });
  const coverImage = post.coverImage ? (newUrlBySource.get(post.coverImage) ?? post.coverImage) : null;
  return { ...post, body, coverImage };
}

/**
 * Dry-run helper: ask WordPress (HEAD) for the size of images whose size the API did not give,
 * and flag the ones over the bucket limit. Reads only.
 */
export async function measureUnknownSizes(images: ImagePlan[], http: Http): Promise<void> {
  for (const image of images) {
    if (image.bytes !== null || image.problem) continue;
    try {
      const res = await http.request(image.candidates[0]!, { method: 'HEAD', redirect: 'follow' });
      await res.body?.cancel().catch(() => {});
      if (!res.ok) {
        image.problem = `WordPress answered HTTP ${res.status}`;
        continue;
      }
      const length = Number(res.headers.get('content-length'));
      if (Number.isFinite(length) && length > 0) image.bytes = length;
      if (image.bytes !== null && image.bytes > MAX_DOWNLOAD_BYTES) {
        image.problem = `${(image.bytes / 1048576).toFixed(1)} MB is too large to convert`;
      }
    } catch (err) {
      image.problem = err instanceof Error ? err.message : String(err);
    }
  }
}

/** Public base for objects in the bucket: the media CDN when configured, else the bucket's public URL. */
export function publicMediaBase(env: { SUPABASE_URL?: string; MEDIA_CDN_URL?: string }): string | null {
  const trim = (v: string | undefined) => (v ?? '').trim().replace(/\/+$/, '');
  const cdn = trim(env.MEDIA_CDN_URL);
  if (cdn) return cdn;
  const supabase = trim(env.SUPABASE_URL);
  return supabase ? `${supabase}/storage/v1/object/public/${BUCKET}` : null;
}

export function publicUrlFor(base: string, objectPath: string): string {
  return `${base}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;
}

/** Image type from the first bytes; the server's Content-Type is not trusted. */
export function sniffImage(bytes: Uint8Array): string | null {
  const at = (i: number) => bytes[i] ?? -1;
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 12))) return 'image/avif';
  return null;
}

export type EnsureResult =
  | { status: 'exists' | 'uploaded'; url: string; from?: string; bytes?: number }
  | { status: 'failed'; reason: string };

export interface StorageOptions {
  supabaseUrl: string;
  serviceRoleKey: string;
  publicBase: string;
  http: Http;
  /** Image conversion; defaults to WebP via sharp. Injected in tests. */
  convert?: (data: ArrayBuffer) => Promise<Uint8Array>;
}

/** Uploads to the store's media bucket through the Storage REST API. Only used under `--apply`. */
export function createStorage(options: StorageOptions) {
  const root = options.supabaseUrl.trim().replace(/\/+$/, '');
  const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/');
  const done = new Map<string, EnsureResult>();

  async function exists(objectPath: string): Promise<boolean> {
    const res = await options.http.request(`${root}/storage/v1/object/public/${BUCKET}/${encode(objectPath)}`, { method: 'HEAD' });
    await res.body?.cancel().catch(() => {});
    return res.ok;
  }

  async function download(url: string): Promise<{ data: ArrayBuffer; mime: string } | { reason: string }> {
    const res = await options.http.request(url, { redirect: 'follow' });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { reason: `HTTP ${res.status}` };
    }
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_DOWNLOAD_BYTES) {
      await res.body?.cancel().catch(() => {});
      return { reason: `${declared} bytes is too large to convert` };
    }
    const data = await res.arrayBuffer();
    if (data.byteLength > MAX_DOWNLOAD_BYTES) return { reason: `${data.byteLength} bytes is too large to convert` };
    const mime = sniffImage(new Uint8Array(data, 0, Math.min(16, data.byteLength)));
    if (!mime || !ALLOWED_MIME.has(mime)) return { reason: 'not a JPEG, PNG, WebP or AVIF image' };
    return { data, mime };
  }

  async function ensureOnce(image: ImagePlan): Promise<EnsureResult> {
    const url = publicUrlFor(options.publicBase, image.objectPath);
    if (await exists(image.objectPath)) return { status: 'exists', url };
    const reasons: string[] = [];
    // The full-size original first: conversion makes it fit. Renditions are only a fallback.
    const sources = [...new Set([image.sourceUrl, ...image.candidates])];
    for (const candidate of sources) {
      const got = await download(candidate);
      if ('reason' in got) {
        reasons.push(`${candidate}: ${got.reason}`);
        continue;
      }
      let webp: Uint8Array;
      try {
        webp = await (options.convert ?? toWebp)(got.data);
      } catch (err) {
        reasons.push(`${candidate}: could not convert to WebP (${err instanceof Error ? err.message : String(err)})`);
        continue;
      }
      if (webp.byteLength > MAX_BYTES) {
        reasons.push(`${candidate}: ${webp.byteLength} bytes after conversion is over the 2 MB bucket limit`);
        continue;
      }
      const res = await options.http.request(`${root}/storage/v1/object/${BUCKET}/${encode(image.objectPath)}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.serviceRoleKey}`,
          apikey: options.serviceRoleKey,
          'content-type': 'image/webp',
          'cache-control': 'max-age=31536000',
          'x-upsert': 'false',
        },
        body: new Blob([webp as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
      });
      const text = await res.text().catch(() => '');
      if (res.ok) return { status: 'uploaded', url, from: candidate, bytes: webp.byteLength };
      if (res.status === 409 || /duplicate|already exists/i.test(text)) return { status: 'exists', url };
      return { status: 'failed', reason: `upload answered HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
    return { status: 'failed', reason: reasons.join('; ') || 'nothing to download' };
  }

  /** Make sure the image is in the bucket (skip when it already is). Never throws. */
  async function ensure(image: ImagePlan): Promise<EnsureResult> {
    const known = done.get(image.sourceUrl);
    if (known) return known;
    let result: EnsureResult;
    try {
      result = await ensureOnce(image);
    } catch (err) {
      result = { status: 'failed', reason: err instanceof Error ? err.message : String(err) };
    }
    done.set(image.sourceUrl, result);
    return result;
  }

  return { ensure };
}
