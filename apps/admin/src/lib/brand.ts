/**
 * Which store this admin is for. Read from the build environment, so a new client is
 * `VITE_BRAND_NAME` / `VITE_SITE_URL` plus a replacement `public/brand-logo.svg`, never a code edit.
 */
export const BRAND_NAME: string = import.meta.env.VITE_BRAND_NAME?.trim() || 'Store';

/** Storefront host without protocol, e.g. "example.com". */
export const SITE_HOST: string =
  (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || 'example.com';

export const BRAND_LOGO = '/brand-logo.svg';

