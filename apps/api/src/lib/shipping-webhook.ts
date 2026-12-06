/**
 * Carrier tracking webhook (Shiprocket → POST /webhooks/shipping).
 *
 * The push is treated as a nudge, not as the truth: it tells us *which* parcel moved, and the
 * status is then re-read from the carrier's authenticated API by the same code the poller uses
 * (lib/tracking.ts). So a forged or replayed call can at most trigger a refresh, the payload's
 * field names only matter for finding the AWB, and the monotonic status rules stay in one place.
 *
 * Shiprocket's rules for the endpoint (apidocs.shiprocket.in, Webhooks):
 *   - set in the panel under Settings → API → Webhooks, with a security token;
 *   - the token arrives in the `x-api-key` header;
 *   - the URL must not contain "shiprocket", "kartrocket", "sr" or "kr" (hence /webhooks/shipping);
 *   - the endpoint must answer HTTP 200.
 */
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { syncOrderTracking, syncReturnTracking, type SyncResult } from './tracking';

/** Shared secret typed into the carrier panel. Unset → the endpoint refuses every call. */
export const shippingWebhookToken: string | null = process.env.SHIPPING_WEBHOOK_TOKEN?.trim() || null;

/** Constant-time check of the `x-api-key` header against the configured token. Pure, for tests. */
export function webhookTokenMatches(expected: string | null, received: string | string[] | undefined): boolean {
  if (!expected || typeof received !== 'string' || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * The AWB a tracking push is about. Shiprocket has sent it as `awb`; `awb_code` and `awb_number`
 * are accepted too, since payload shapes differ between their webhook versions. Pure, for tests.
 */
export function awbFromShippingWebhook(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  for (const key of ['awb', 'awb_code', 'awb_number']) {
    const raw = b[key];
    if (raw == null) continue;
    const value = String(raw).trim();
    if (/^[A-Za-z0-9-]{4,40}$/.test(value)) return value;
  }
  return null;
}

export type ShippingWebhookOutcome =
  | { kind: 'order'; result: SyncResult }
  | { kind: 'return'; result: SyncResult }
  | { kind: 'unknown_awb' };

/** Re-sync whichever outbound parcel or return carries this AWB. */
export async function syncByWaybill(awb: string): Promise<ShippingWebhookOutcome> {
  if (!db) return { kind: 'unknown_awb' };
  const [fulfillment] = await db
    .select({ orderId: schema.fulfillments.orderId })
    .from(schema.fulfillments)
    .where(eq(schema.fulfillments.trackingNumber, awb))
    .limit(1);
  if (fulfillment) return { kind: 'order', result: await syncOrderTracking(fulfillment.orderId) };

  const [ret] = await db
    .select({ id: schema.returnRequests.id })
    .from(schema.returnRequests)
    .where(eq(schema.returnRequests.waybill, awb))
    .limit(1);
  if (ret) return { kind: 'return', result: await syncReturnTracking(ret.id) };

  return { kind: 'unknown_awb' };
}
