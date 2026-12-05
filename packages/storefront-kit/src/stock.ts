import type { ApiError } from './api';

/**
 * Turn a cart API failure into a sentence the shopper can act on, or null when the failure is not
 * a stock one (callers keep their own generic message). The API answers 409 with `out_of_stock`, or
 * `insufficient_stock` plus how many are left and how many the cart already holds.
 *
 * `label` names what was being added ("S / Grey") when the caller knows it.
 */
export function stockMessage(err: unknown, label?: string | null): string | null {
  const e = err as Partial<ApiError> | null;
  const code = e?.body?.error;
  if (code === 'out_of_stock') return label ? `${label} is out of stock.` : 'This item is out of stock.';
  if (code === 'insufficient_stock') {
    const available = Number(e?.body?.available ?? 0);
    const inCart = Number(e?.body?.inCart ?? 0);
    if (inCart > 0) return `Only ${available} available — you already have ${inCart} in your cart.`;
    return `Only ${available} left in stock.`;
  }
  return null;
}

/**
 * Which variants can be bought right now, keyed by variant id: booleans only, never counts. Stock
 * lives behind staff-only RLS, so it comes from the API. Keeps structured data and the product
 * feed truthful (a page that says "in stock" while the button says "out of stock" is what Google's
 * availability-mismatch warnings are about).
 *
 * Returns null when the API can't be reached; callers should then treat active variants as available.
 * `fetchInit` lets a Next storefront pass `{ next: { revalidate, tags } }`.
 */
export async function getVariantStock(
  apiBaseUrl: string,
  fetchInit?: RequestInit & { next?: unknown },
): Promise<Record<string, boolean> | null> {
  try {
    const res = await fetch(`${apiBaseUrl.replace(/\/+$/, '')}/v1/catalog/stock`, fetchInit);
    if (!res.ok) return null;
    const body = (await res.json()) as { variants?: Record<string, boolean> };
    return body.variants ?? null;
  } catch {
    return null;
  }
}
