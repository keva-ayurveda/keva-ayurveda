/**
 * Swarnabindu Prashana dates (Keva-owned; see SWARNABINDU.md): reading and saving them, and the poster upload.
 * The API is apps/api/src/routes/swarnabindu.ts; the storefront page is /swarnabindu.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { supabase } from './supabase';
import { prepareProductImage } from './upload';

export type SwarnabinduPoster = { url: string; alt: string; width: number; height: number };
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

/**
 * Upload a poster: the same checks and compression as a product image (WebP, longest side at most 1600px), stored
 * in the bucket's `swarnabindu/` folder. Returns its public URL and size, which the page needs to lay it out.
 */
export async function uploadSwarnabinduPoster(input: File): Promise<Omit<SwarnabinduPoster, 'alt'>> {
  if (!supabase) throw new Error('Storage is not configured.');
  const file = await prepareProductImage(input);
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  const ext = file.type === 'image/jpeg' ? 'jpg' : 'webp';
  const path = `swarnabindu/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return { url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, ...size };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A date as the page shows it: month, day of the month, weekday. Same rule as the storefront's. */
export function swarnabinduRow(iso: string): { month: string; date: string; day: string } {
  const d = new Date(`${iso}T00:00:00Z`);
  return { month: MONTHS[d.getUTCMonth()] ?? '', date: iso.slice(8, 10), day: DAYS[d.getUTCDay()] ?? '' };
}
