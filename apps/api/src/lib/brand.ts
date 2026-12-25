/**
 * The one place the API learns which store it is serving.
 *
 * Everything customer-facing that carries the store's identity (email shell, sender name, order
 * numbers, vendor default, Meta event URLs) reads from here, so a new client is a set of
 * environment variables, not a code change. Engine code must never hard-code a store name,
 * domain or colour.
 *
 *   BRAND_NAME            display name                         (default "Store")
 *   BRAND_SITE_URL        public storefront origin             (default http://localhost:3000)
 *   BRAND_LOGO_URL        public https logo for emails; blank = wordmark only
 *   BRAND_LOGO_SIZE       the logo's size in emails, WIDTHxHEIGHT in px (default 56x56); e.g. 186x36 for a wide logo
 *   BRAND_LOGO_HAS_NAME   true when the logo image already shows the store name: the typed wordmark is left out
 *   BRAND_EMAIL_TAGLINE   one line under the email footer, e.g. "7-day returns · Made in India"
 *   BRAND_COLOR_INK       headings and wordmark                (default #1C1917)
 *   BRAND_COLOR_ACCENT    links and highlights                 (default #A16207)
 *   BRAND_COLOR_BG        page background behind the email card (default #FAFAF9)
 *   ORDER_NUMBER_PREFIX   "ORD" gives ORD-1001                 (default ORD)
 *   ORDER_NUMBER_START    first order number                   (default 1001)
 */
const trimSlash = (s: string) => s.replace(/\/+$/, '');

/** "186x36" → { width: 186, height: 36 }; anything else (or sizes outside 16–600 px) → 56x56. */
export function logoSize(raw: string | undefined): { width: number; height: number } {
  const m = /^\s*(\d{2,3})\s*x\s*(\d{2,3})\s*$/i.exec(raw ?? '');
  const w = Number(m?.[1]);
  const h = Number(m?.[2]);
  const ok = (n: number) => n >= 16 && n <= 600;
  return m && ok(w) && ok(h) ? { width: w, height: h } : { width: 56, height: 56 };
}

export const brand = {
  name: process.env.BRAND_NAME?.trim() || 'Store',
  siteUrl: trimSlash(process.env.BRAND_SITE_URL?.trim() || 'http://localhost:3000'),
  logoUrl: process.env.BRAND_LOGO_URL?.trim() || '',
  logoSize: logoSize(process.env.BRAND_LOGO_SIZE),
  logoHasName: process.env.BRAND_LOGO_HAS_NAME?.trim().toLowerCase() === 'true',
  emailTagline: process.env.BRAND_EMAIL_TAGLINE?.trim() || '',
  orderPrefix: process.env.ORDER_NUMBER_PREFIX?.trim() || 'ORD',
  orderStart: Math.max(1, Number(process.env.ORDER_NUMBER_START) || 1001),
  colors: {
    ink: process.env.BRAND_COLOR_INK?.trim() || '#1C1917',
    accent: process.env.BRAND_COLOR_ACCENT?.trim() || '#A16207',
    bg: process.env.BRAND_COLOR_BG?.trim() || '#FAFAF9',
  },
} as const;

/** Host part of the storefront URL, e.g. "example.com". */
export const siteHost = brand.siteUrl.replace(/^https?:\/\//, '');
