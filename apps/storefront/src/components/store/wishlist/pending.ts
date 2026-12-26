/*
 * The product a signed-out shopper tried to save. Kept for this tab only, so it survives the trip to the
 * sign-in page (or to Google and back) and is saved once they are signed in (wishlist-resume.tsx).
 */
const KEY = "keva_wishlist_pending";
/** Older than this, the tap is forgotten: signing in much later should not save something unexpectedly. */
const MAX_AGE_MS = 15 * 60 * 1000;

export function rememberPending(productId: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ productId, at: Date.now() }));
  } catch {
    /* storage blocked: the shopper taps the heart again after signing in */
  }
}

/** The remembered product, removed as it is read. */
export function takePending(): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const { productId, at } = JSON.parse(raw) as { productId?: unknown; at?: unknown };
    return typeof productId === "string" && typeof at === "number" && Date.now() - at < MAX_AGE_MS ? productId : null;
  } catch {
    return null;
  }
}
