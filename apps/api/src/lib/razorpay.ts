/**
 * Razorpay PaymentGateway adapter (Backend §7.1, §12). Implemented over Razorpay's REST API with
 * Basic auth + node:crypto HMAC — no SDK dependency — and degrades gracefully: when keys are
 * absent `razorpayConfigured` is false and the checkout falls back to COD-only.
 */
import crypto from 'node:crypto';
import type { PaymentGateway } from '@store/core';
import type { GatewayPayment, GatewayRefund } from './reconcile';

const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

export const razorpayConfigured = !!(keyId && keySecret);
/** Publishable key id — safe to hand to the browser to open Razorpay Checkout. */
export const razorpayKeyId = keyId ?? null;

function authHeader(): string {
  return 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export const razorpay: PaymentGateway = {
  async createOrder(input) {
    if (!razorpayConfigured) throw new Error('razorpay_not_configured');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: authHeader() },
      body: JSON.stringify({
        amount: input.amount, // paise
        currency: input.currency,
        receipt: input.receipt,
        notes: input.notes ?? {},
      }),
    });
    if (!res.ok) throw new Error(`razorpay_order_failed: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as { id: string };
    return { providerOrderId: data.id };
  },

  verifyWebhookSignature(rawBody, signature) {
    if (!webhookSecret) return false;
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    return timingSafeEqualHex(expected, signature);
  },

  async refund(paymentId, amount) {
    if (!razorpayConfigured) throw new Error('razorpay_not_configured');
    const res = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}/refund`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: authHeader() },
      body: JSON.stringify({ amount }),
    });
    if (!res.ok) throw new Error(`razorpay_refund_failed: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as { id: string };
    return { providerRefundId: data.id };
  },
};

/** The fields of a Razorpay payment entity that confirming an order depends on. */
export interface RazorpayPayment {
  id: string;
  /** created | authorized | captured | refunded | failed */
  status: string;
  /** Paise. */
  amount: number;
  currency: string;
  order_id: string | null;
  method: string | null;
}

/**
 * Fetch a payment straight from Razorpay. The checkout handler's signature only proves that
 * this payment id belongs to this Razorpay order id; it says nothing about whether the money
 * was actually captured, for how much, or in what currency. Those come from the gateway itself.
 *
 * createOrder doesn't set `payment_capture`, so capture follows the account's dashboard setting
 * (automatic by default) and a payment can sit at 'authorized' for a moment before it flips to
 * 'captured'. Callers treat 'authorized' as "not yet", not as paid.
 */
export async function fetchPayment(paymentId: string): Promise<RazorpayPayment> {
  if (!razorpayConfigured) throw new Error('razorpay_not_configured');
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { authorization: authHeader() },
  });
  if (!res.ok) throw new Error(`razorpay_payment_fetch_failed: ${res.status}`);
  return (await res.json()) as RazorpayPayment;
}

/** Verify the checkout handler signature (razorpay_order_id|razorpay_payment_id) for optimistic UI. */
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
): boolean {
  if (!keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeEqualHex(expected, signature);
}

// ---------- reads for payment reconciliation (BRF-06, lib/reconcile.ts) ----------
// Each call is one GET with a timeout. Records are cut down to ids, money and status here, so the
// customer's email and phone that the gateway returns never reach a report or a log. Errors carry
// the HTTP status only. Every function is a no-op (empty / null) when Razorpay is not configured.

/* eslint-disable @typescript-eslint/no-explicit-any */
const toGatewayPayment = (p: any): GatewayPayment => ({
  id: String(p.id),
  orderId: typeof p.order_id === 'string' ? p.order_id : null,
  amount: Number(p.amount),
  currency: String(p.currency ?? 'INR'),
  status: String(p.status),
  createdAt: Number(p.created_at),
});

const toGatewayRefund = (r: any): GatewayRefund => ({
  id: String(r.id),
  paymentId: String(r.payment_id),
  amount: Number(r.amount),
  status: String(r.status),
  createdAt: Number(r.created_at),
});
/* eslint-enable @typescript-eslint/no-explicit-any */

function razorpayGet(path: string): Promise<Response> {
  return fetch(`https://api.razorpay.com${path}`, {
    headers: { authorization: authHeader() },
    signal: AbortSignal.timeout(20_000),
  });
}

/** One page of a list API over [from, to) in unix seconds. Razorpay's `to` is inclusive. */
async function listPage(
  resource: 'payments' | 'refunds',
  window: { from: number; to: number },
  skip: number,
  count: number,
): Promise<unknown[]> {
  const qs = new URLSearchParams({
    from: String(window.from),
    to: String(window.to - 1),
    count: String(count),
    skip: String(skip),
  });
  const res = await razorpayGet(`/v1/${resource}?${qs}`);
  if (!res.ok) throw new Error(`razorpay_${resource}_list_failed: ${res.status}`);
  const data = (await res.json()) as { items?: unknown[] };
  return data.items ?? [];
}

/** Payments created in the window, one page (count ≤ 100). */
export async function listPaymentsPage(
  window: { from: number; to: number },
  skip: number,
  count = 100,
): Promise<GatewayPayment[]> {
  if (!razorpayConfigured) return [];
  return (await listPage('payments', window, skip, count)).map(toGatewayPayment);
}

/** Refunds created in the window, one page (count ≤ 100). */
export async function listRefundsPage(
  window: { from: number; to: number },
  skip: number,
  count = 100,
): Promise<GatewayRefund[]> {
  if (!razorpayConfigured) return [];
  return (await listPage('refunds', window, skip, count)).map(toGatewayRefund);
}

/** One record by id; null when the gateway does not know the id (400/404). */
async function getById<T>(path: string, map: (x: unknown) => T): Promise<T | null> {
  if (!razorpayConfigured) return null;
  const res = await razorpayGet(path);
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`razorpay_fetch_failed: ${res.status}`);
  return map(await res.json());
}

export const lookupGatewayPayment = (id: string): Promise<GatewayPayment | null> =>
  getById(`/v1/payments/${encodeURIComponent(id)}`, toGatewayPayment);

export const lookupGatewayRefund = (id: string): Promise<GatewayRefund | null> =>
  getById(`/v1/refunds/${encodeURIComponent(id)}`, toGatewayRefund);
