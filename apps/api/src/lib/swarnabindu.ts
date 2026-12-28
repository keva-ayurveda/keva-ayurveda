/**
 * Swarnabindu Prashana dates (Keva-owned; see SWARNABINDU.md).
 *
 * The year's dates and its poster, edited in the admin (Content > Swarnabindu) and shown on the storefront's
 * /swarnabindu page. Saved as one row in the engine's `content_blocks` table, key `swarnabindu`, so no table of its
 * own is needed. The storefront works out the month and weekday from each date, so staff only pick dates.
 */
import { z } from 'zod';

export const SWARNABINDU_KEY = 'swarnabindu';
export const SWARNABINDU_MAX_DATES = 40;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Not a real date');

export const swarnabinduPoster = z.object({
  url: z.string().trim().url().max(1000),
  alt: z.string().trim().min(1).max(300),
  width: z.number().int().min(100).max(10000),
  height: z.number().int().min(100).max(10000),
  // swarnabindu (Keva-owned; see SWARNABINDU.md): a JPEG copy for WhatsApp, which rejects WebP. Posters saved before
  // this have none.
  jpegUrl: z.string().trim().url().max(1000).optional(),
});

export const swarnabinduInput = z
  .object({
    dates: z.array(isoDate).min(1, 'Add at least one date').max(SWARNABINDU_MAX_DATES),
    poster: swarnabinduPoster.nullable(),
  })
  .superRefine((v, ctx) => {
    const years = new Set(v.dates.map((d) => d.slice(0, 4)));
    if (years.size > 1) ctx.addIssue({ code: 'custom', path: ['dates'], message: 'All dates must be in the same year' });
    if (new Set(v.dates).size !== v.dates.length) {
      ctx.addIssue({ code: 'custom', path: ['dates'], message: 'A date is listed twice' });
    }
  })
  // stored sorted, so the page and the admin always list them in calendar order
  .transform((v) => ({ ...v, dates: [...v.dates].sort() }));

export type SwarnabinduData = z.infer<typeof swarnabinduInput>;

/** The year the dates are for (they are all in one year). */
export const swarnabinduYear = (data: Pick<SwarnabinduData, 'dates'>): number => Number(data.dates[0]?.slice(0, 4));

/** A stored block's data read back safely: anything that no longer passes the rules reads as nothing. */
export function readSwarnabindu(data: unknown): SwarnabinduData | null {
  const parsed = swarnabinduInput.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Every URL on a poster that goes out or is shown (the page image and the JPEG copy sent on WhatsApp). Pure. */
export function posterMediaUrls(poster: { url: string; jpegUrl?: string | undefined } | null | undefined): string[] {
  if (!poster) return [];
  return poster.jpegUrl ? [poster.url, poster.jpegUrl] : [poster.url];
}
