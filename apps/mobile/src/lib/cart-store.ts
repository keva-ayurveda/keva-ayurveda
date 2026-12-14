/**
 * Pure cart rules shared by the cart provider. The cart itself lives on the server; the app only
 * keeps `{ id, token }` (the token proves ownership of a guest cart and is returned once, on create).
 */

export interface CartRef {
  id: string;
  token: string;
}

export const CART_STORAGE_KEY = 'keva_cart';

/** The ref to store after a cart response: the response's token, else the one already held. */
export function cartRefFrom(cart: { id: string; token?: string }, current: CartRef | null): CartRef | null {
  const token = cart.token ?? (current?.id === cart.id ? current.token : undefined);
  return token ? { id: cart.id, token } : null;
}

export function parseCartRef(raw: string | null): CartRef | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CartRef>;
    return typeof v?.id === 'string' && typeof v?.token === 'string' ? { id: v.id, token: v.token } : null;
  } catch {
    return null;
  }
}

/**
 * Whether an API error means the stored cart can no longer be used (expired, deleted, token
 * mismatch, or already turned into an order), so the app should forget it and start fresh.
 */
export function shouldClearCart(err: unknown): boolean {
  const e = err as { status?: number; body?: { error?: string } } | null;
  if (!e?.status) return false;
  if (e.status === 404 || e.status === 403 || e.status === 401) return true;
  return e.status === 409 && e.body?.error === 'cart already checked out';
}
