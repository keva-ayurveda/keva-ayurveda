/**
 * Swarnabindu Prashana dates (Keva-owned; see SWARNABINDU.md): reading and saving them, and the poster upload.
 * The API is apps/api/src/routes/swarnabindu.ts; the storefront page is /swarnabindu.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { supabase } from './supabase';
import { prepareProductImage } from './upload';

/** `jpegUrl`: a JPEG copy for WhatsApp, which rejects WebP (swarnabindu (Keva-owned; see SWARNABINDU.md)). Absent on older posters. */
export type SwarnabinduPoster = { url: string; alt: string; width: number; height: number; jpegUrl?: string };
export type SwarnabinduData = { dates: string[]; poster: SwarnabinduPoster | null };

const KEY = ['swarnabindu'] as const;
const BUCKET = 'product-media'; // the store's one public media bucket (staff write, public read)

export function useSwarnabindu() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ saved: SwarnabinduData | null; active: boolean }>('/v1/admin/swarnabindu'),
  });
}

export function useSaveSwarnabindu() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: SwarnabinduData) => api.put<{ saved: SwarnabinduData }>('/v1/admin/swarnabindu', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ['content-blocks'] });
    },
  });
}

const JPEG_MAX_BYTES = 5 * 1024 * 1024; // WhatsApp's limit for an image header
/** JPEG quality tries, in order: the first that fits under the limit wins (the last is used regardless). */
export const JPEG_QUALITIES = [0.85, 0.7] as const;

/** Draw an image on a white canvas and encode it as JPEG, retrying at lower quality if over 5 MB. */
async function toJpeg(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare the poster for WhatsApp.');
    ctx.fillStyle = '#ffffff'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    let blob: Blob | null = null;
    for (const q of JPEG_QUALITIES) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
      if (!blob) throw new Error('Could not prepare the poster for WhatsApp.');
      if (blob.size <= JPEG_MAX_BYTES) break;
    }
    return blob as Blob;
  } finally {
    bitmap.close();
  }
}

/**
 * Upload a poster: the same checks and compression as a product image (WebP, longest side at most 1600px), stored
 * in the bucket's `swarnabindu/` folder, plus a JPEG copy beside it (same name, `.jpg`) for WhatsApp. Returns both
 * public URLs and the size, which the page needs to lay it out. If the JPEG fails, the WebP is removed and this throws.
 */
export async function uploadSwarnabinduPoster(input: File): Promise<Omit<SwarnabinduPoster, 'alt'> & { jpegUrl: string }> {
  if (!supabase) throw new Error('Storage is not configured.');
  const file = await prepareProductImage(input);
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  const ext = file.type === 'image/jpeg' ? 'jpg' : 'webp';
  const id = crypto.randomUUID();
  const path = `swarnabindu/${id}.${ext}`;
  const store = supabase.storage.from(BUCKET);
  const { error } = await store.upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(error.message);
  const jpegPath = `swarnabindu/${id}.jpg`;
  if (path === jpegPath) {
    // The prepared image is already a JPEG: it is its own copy.
    return { url: store.getPublicUrl(path).data.publicUrl, jpegUrl: store.getPublicUrl(path).data.publicUrl, ...size };
  }
  try {
    const jpeg = await toJpeg(file);
    const { error: jpegError } = await store.upload(jpegPath, jpeg, {
      cacheControl: '31536000',
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (jpegError) throw new Error(jpegError.message);
  } catch (e) {
    await store.remove([path]).catch(() => undefined); // keep nothing half-saved
    throw e;
  }
  return { url: store.getPublicUrl(path).data.publicUrl, jpegUrl: store.getPublicUrl(jpegPath).data.publicUrl, ...size };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A date as the page shows it: month, day of the month, weekday. Same rule as the storefront's. */
export function swarnabinduRow(iso: string): { month: string; date: string; day: string } {
  const d = new Date(`${iso}T00:00:00Z`);
  return { month: MONTHS[d.getUTCMonth()] ?? '', date: iso.slice(8, 10), day: DAYS[d.getUTCDay()] ?? '' };
}
