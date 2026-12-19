/**
 * Razorpay reads that only the yoga module needs (kept out of lib/razorpay.ts, an engine file).
 */

export type OrderPayment = { id: string; status: string; amount: number; currency: string };

/** The payments made against one Razorpay order. Throws on a non-2xx answer or a timeout. */
export async function fetchOrderPayments(
  orderId: string,
  deps: { fetch?: typeof fetch; keyId?: string; keySecret?: string } = {},
): Promise<OrderPayment[]> {
  const keyId = deps.keyId ?? process.env.RAZORPAY_KEY_ID;
  const keySecret = deps.keySecret ?? process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error('razorpay_not_configured');
  const res = await (deps.fetch ?? fetch)(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64') },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`razorpay_order_payments_failed: ${res.status}`);
  const data = (await res.json()) as { items?: OrderPayment[] };
  return (data.items ?? []).map(({ id, status, amount, currency }) => ({ id, status, amount, currency }));
}
