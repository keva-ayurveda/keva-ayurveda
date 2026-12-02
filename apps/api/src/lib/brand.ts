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
 *   BRAND_EMAIL_TAGLINE   one line under the email footer, e.g. "7-day returns · Made in India"
 *   BRAND_COLOR_INK       headings and wordmark                (default #1C1917)
 *   BRAND_COLOR_ACCENT    links and highlights                 (default #A16207)
 *   BRAND_COLOR_BG        page background behind the email card (default #FAFAF9)
 *   ORDER_NUMBER_PREFIX   "ORD" gives ORD-1001                 (default ORD)
 *   ORDER_NUMBER_START    first order number                   (default 1001)
 */
const trimSlash = (s: string) => s.replace(/\/+$/, '');

export const brand = {
  name: process.env.BRAND_NAME?.trim() || 'Store',
  siteUrl: trimSlash(process.env.BRAND_SITE_URL?.trim() || 'http://localhost:3000'),
  logoUrl: process.env.BRAND_LOGO_URL?.trim() || '',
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
