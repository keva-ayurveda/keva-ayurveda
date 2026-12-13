import { supabase } from './supabase';

/*
 * Product image uploads: what staff may pick, and what actually gets stored.
 *
 * Every image is checked by its bytes (not its file name), decoded, resized to at most 1600px on
 * the long edge and re-encoded as compressed WebP before it reaches the `product-media` bucket.
 * The original is never uploaded. The bucket enforces the same formats and a 2 MB ceiling
 * (packages/db/sql/02_storage.sql), and the API only accepts image URLs that live in this
 * store's own media storage, so a pasted link cannot bypass these rules.
 */

const BUCKET = 'product-media';

/** Formats staff may upload. GIF (animation cannot be compressed here) and SVG (can carry script) are refused. */
export const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif';

const configuredMb = Number(import.meta.env.VITE_MEDIA_MAX_UPLOAD_MB);
/** Largest original a staff member may pick, in MB (VITE_MEDIA_MAX_UPLOAD_MB, default 5, at most 25). */
export const MAX_UPLOAD_MB = Number.isFinite(configuredMb) && configuredMb > 0 ? Math.min(configuredMb, 25) : 5;
const MAX_UPLOAD_BYTES = Math.round(MAX_UPLOAD_MB * 1024 * 1024);

/** One line for the uploader's helper text. */
export const UPLOAD_RULES = `JPG, PNG, WebP or AVIF, up to ${MAX_UPLOAD_MB} MB. Saved as compressed WebP, max 1600px.`;

/** Product shots are shown at most ~1200px wide; the storefront's optimiser downsizes further per device. */
const MAX_EDGE = 1600;
/** Decoding anything bigger can exhaust a phone's or laptop's tab memory. */
const MAX_PIXELS = 40_000_000;
/** What may be stored after compression: comfortably under the bucket's 2 MB limit. */
const MAX_STORED_BYTES = 1.5 * 1024 * 1024;
/** Tried in order until the result fits MAX_STORED_BYTES. */
const QUALITIES = [0.86, 0.78, 0.68];

/** A refusal with copy that can be shown to staff as-is. */
export class ImageRejected extends Error {}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));

type Sniffed = 'jpeg' | 'png' | 'webp' | 'avif' | 'heic' | null;

/** Identify the format from the file's first bytes; the name and the browser's MIME guess can lie. */
async function sniff(file: Blob): Promise<Sniffed> {
  const b = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'png';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp';
  if (ascii(b, 4, 8) === 'ftyp') {
    const brands = ascii(b, 8, 32);
    if (/avi[fs]/.test(brands)) return 'avif';
    if (/hei[cfxs]|mif1|msf1|hevc/.test(brands)) return 'heic';
  }
  return null;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Validate and compress one picked file. Throws ImageRejected with staff-facing copy when the
 * file is too heavy, not a supported image, too large to decode, or still too big once compressed.
 */
export async function prepareProductImage(input: File): Promise<File> {
  const name = input.name || 'This image';
  if (input.size === 0) throw new ImageRejected(`${name} is empty.`);
  if (input.size > MAX_UPLOAD_BYTES) {
    throw new ImageRejected(
      `${name} is ${formatSize(input.size)}. The limit is ${MAX_UPLOAD_MB} MB: export a smaller version and try again.`,
    );
  }

  const kind = await sniff(input);
  if (kind === 'heic') throw new ImageRejected(`${name} is a HEIC photo. Export it as JPG (or PNG) and try again.`);
  if (!kind) throw new ImageRejected(`${name} isn't a JPG, PNG, WebP or AVIF image.`);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(input);
  } catch {
    throw new ImageRejected(`${name} couldn't be opened as an image. The file may be damaged.`);
  }

  try {
    const { width, height } = bitmap;
    if (width * height > MAX_PIXELS) {
      throw new ImageRejected(`${name} is ${width}×${height} pixels, too large to process. Resize it below 40 megapixels.`);
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const base = (input.name.replace(/\.[^.]+$/, '') || 'image').slice(0, 80);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageRejected(`${name} couldn't be processed in this browser.`);
    ctx.drawImage(bitmap, 0, 0, w, h);

    let webpSupported = true;
    for (const q of QUALITIES) {
      const blob = await toBlob(canvas, 'image/webp', q);
      if (!blob || blob.type !== 'image/webp') {
        webpSupported = false; // Safari cannot encode WebP from a canvas.
        break;
      }
      if (blob.size <= MAX_STORED_BYTES) return new File([blob], `${base}.webp`, { type: 'image/webp' });
    }

    if (!webpSupported) {
      // JPEG fallback has no transparency: paint white under the image first.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, w, h);
      for (const q of QUALITIES) {
        const blob = await toBlob(canvas, 'image/jpeg', q);
        if (blob && blob.type === 'image/jpeg' && blob.size <= MAX_STORED_BYTES) {
          return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
        }
      }
    }

    throw new ImageRejected(`${name} is still too large after compression. Try a smaller or simpler image.`);
  } finally {
    bitmap.close();
  }
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const MEDIA_CDN_URL = (import.meta.env.VITE_MEDIA_CDN_URL ?? '').trim().replace(/\/+$/, '');

/** True when the URL already points at this store's product images (bucket or media CDN). */
export function isOwnMediaUrl(raw: string): boolean {
  let href: string;
  try {
    href = new URL(raw.trim()).href;
  } catch {
    return false;
  }
  const bases = [SUPABASE_URL && `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`, MEDIA_CDN_URL && `${MEDIA_CDN_URL}/`];
  return bases.some((b) => !!b && href.startsWith(b));
}

/** Folders inside the bucket, one per kind of picture, so product shots and collection images stay apart. */
export type MediaFolder = 'products' | 'collections';

/**
 * Upload an image file to the public `product-media` bucket after validating and compressing it,
 * and return its permanent public URL. Requires a staff session (bucket RLS: staff insert).
 */
export async function uploadProductImage(input: File, folder: MediaFolder = 'products'): Promise<string> {
  if (!supabase) throw new Error('Storage is not configured.');
  const file = await prepareProductImage(input);
  const ext = file.type === 'image/jpeg' ? 'jpg' : 'webp';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * "Paste a URL": images already in this store's storage are used as-is; anything else is
 * downloaded in the browser and goes through the same checks and compression as an upload, so a
 * link can never put a heavy or unsupported file on the storefront. Sites that block cross-origin
 * downloads get a clear "download and upload it instead".
 */
export async function importProductImageFromUrl(raw: string): Promise<string> {
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ImageRejected('Enter a full image link starting with https://');
  }
  if (url.protocol !== 'https:') throw new ImageRejected('Only secure image links (https://) can be imported.');
  if (isOwnMediaUrl(url.href)) return url.href;

  let res: Response;
  try {
    res = await fetch(url.href, { credentials: 'omit', redirect: 'follow', referrerPolicy: 'no-referrer' });
  } catch {
    throw new ImageRejected("That website doesn't allow its images to be imported. Download the image and upload it instead.");
  }
  if (!res.ok) throw new ImageRejected(`Couldn't download that image (the site answered ${res.status}).`);
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) {
    throw new ImageRejected(`That image is ${formatSize(declared)}. The limit is ${MAX_UPLOAD_MB} MB.`);
  }
  const blob = await res.blob();
  const fileName = decodeURIComponent(url.pathname.split('/').pop() || 'image') || 'image';
  return uploadProductImage(new File([blob], fileName, { type: blob.type }));
}
