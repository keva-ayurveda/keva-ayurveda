/**
 * Which store this admin is for. Read from the build environment, so a new client is
 * `VITE_BRAND_NAME` / `VITE_SITE_URL` plus a replacement `public/brand-logo.svg`, never a code edit.
 */
export const BRAND_NAME: string = import.meta.env.VITE_BRAND_NAME?.trim() || 'Store';

/** Storefront host without protocol, e.g. "example.com". */
export const SITE_HOST: string =
  (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || 'example.com';

export const BRAND_LOGO = '/brand-logo.svg';

/**
 * Starting values for a blank product, so the owner doesn't retype them on every product.
 * Build-time, per client: VITE_DEFAULT_PRODUCT_TYPE, VITE_DEFAULT_WEIGHT_GRAMS and
 * VITE_DEFAULT_PARCEL_CM ("length,breadth,height"). Weight and size feed the carrier's volumetric
 * billing, so set them to a typical product for the client's catalogue.
 */
const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const parcel = (import.meta.env.VITE_DEFAULT_PARCEL_CM ?? '').split(',').map((s: string) => Number(s.trim()));
export const PRODUCT_DEFAULTS = {
  type: (import.meta.env.VITE_DEFAULT_PRODUCT_TYPE ?? '').trim(),
  weightGrams: num(import.meta.env.VITE_DEFAULT_WEIGHT_GRAMS, 500),
  lengthCm: num(String(parcel[0]), 20),
  breadthCm: num(String(parcel[1]), 15),
  heightCm: num(String(parcel[2]), 10),
} as const;
