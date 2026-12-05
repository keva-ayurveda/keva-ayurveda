import { supabase } from './supabase';

const BUCKET = 'product-media';
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
/** The bucket's file_size_limit. Re-encoded images land well under it; GIFs are not re-encoded. */
const MAX_BYTES = 5 * 1024 * 1024;

/** Longest edge kept. Product shots are shown at most ~1200px wide (the storefront's
 *  optimiser downsizes further per device), so anything larger is wasted bytes and a slower
 *  first-view encode. */
const MAX_EDGE = 1600;
const WEBP_QUALITY = 0.86;

/**
 * Resize and re-encode to WebP in the browser before upload. A raw phone/PNG export is
 * routinely 0.5–2 MB; the storefront's image optimiser has to download and encode that on the
 * first request for every width, which is the slow first paint a visitor feels. Animated and
 * GIFs are left alone, and the original is kept if re-encoding fails or is larger.
 */
async function toWebp(file: File): Promise<File> {
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', WEBP_QUALITY));
    if (!blob || blob.type !== 'image/webp') return file;
    if (file.type === 'image/webp' && scale === 1 && blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' });
  } catch {
    return file;
  }
}

/**
 * Upload an image file to the public `product-media` Supabase Storage bucket and return its
 * permanent public URL. Requires an authenticated staff session (bucket RLS: staff insert).
 * The returned URL is absolute, so the storefront's mediaUrl() passes it through unchanged.
 */
export async function uploadProductImage(input: File): Promise<string> {
  if (!supabase) throw new Error('Storage is not configured.');
  // Matches the bucket's allowed_mime_types (packages/db/sql/02_storage.sql). SVG is refused: it
  // can carry script, and this bucket is served publicly from the storefront's media origin.
  if (!ALLOWED_TYPES.has(input.type)) throw new Error('Use a JPEG, PNG, WebP, GIF or AVIF image.');
  if (input.size > MAX_BYTES && input.type === 'image/gif') throw new Error('GIFs must be under 5 MB.');
  const file = await toWebp(input);

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `products/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type || undefined,
    upsert: false,
  });
  if (error) throw new Error(error.message);

  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
