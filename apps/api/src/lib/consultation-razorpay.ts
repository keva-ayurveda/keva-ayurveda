/**
 * Razorpay reads that only the consultation module needs (client module, see CONSULTATION.md). Kept out of
 * lib/razorpay.ts, an engine file. Keys come from the same env vars lib/razorpay.ts reads.
 */

export type OrderPayment = { id: string; status: string; amount: number; currency: string };

/** One lookup may take at most this long. */
const TIMEOUT_MS = 10_000;

/**
 * The payments made against one Razorpay order, cut down to id, status and money (the gateway also returns the
 * payer's email and phone, which never leave this function). Throws on a non-2xx answer, a timeout or missing keys.
 */
export async function fetchOrderPayments(
  orderId: string,
  deps: { fetch?: typeof fetch; keyId?: string; keySecret?: string } = {},
): Promise<OrderPayment[]> {
  const keyId = deps.keyId ?? process.env.RAZORPAY_KEY_ID;
  const keySecret = deps.keySecret ?? process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error('razorpay_not_configured');
  const res = await (deps.fetch ?? fetch)(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64') },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`razorpay_order_payments_failed: ${res.status}`);
  const data = (await res.json()) as { items?: OrderPayment[] };
  return (data.items ?? []).map(({ id, status, amount, currency }) => ({
    id: String(id),
    status: String(status),
    amount: Number(amount),
    currency: String(currency ?? 'INR'),
  }));
}
