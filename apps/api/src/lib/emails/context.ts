/**
 * Shared loader for order emails. Every template needs the same things (the order, its lines, a
 * tracking link) and the same early-outs (no database, no order, no email address), so they live
 * here rather than being re-implemented five times with five slightly different bugs.
 */
import { eq, inArray } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { Logger, SendEmailResult } from '../email';
import type { Line } from './layout';
import { EMAIL_PREVIEW_TTL_SECONDS, signDesignUrl } from '../design-assets';

export type { Logger };

type OrderRow = typeof schema.orders.$inferSelect;

export interface OrderEmailContext {
  order: OrderRow;
  items: Line[];
  /** Deep link into the storefront tracker, pre-filled with the order number. */
  trackUrl: string;
}

/**
 * Returns the context, or a `SendEmailResult` describing why no mail can be sent. Callers
 * discriminate with `'sent' in result` — `reason` is optional on SendEmailResult and so cannot
 * narrow the union.
 */
export async function loadOrderEmailContext(
  orderId: string,
  log?: Logger,
): Promise<OrderEmailContext | SendEmailResult> {
  if (!db) return { sent: false, reason: 'no_database' };

  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1);
  if (!order) return { sent: false, reason: 'order_not_found' };
  if (!order.email) {
    log?.info?.(`order ${order.orderNumber} has no email — mail skipped`);
    return { sent: false, reason: 'no_recipient' };
  }

  const rows = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  // A long-lived signed URL: unlike a cart preview, this one is embedded in a static email that
  // may sit unopened in an inbox for weeks (Backend §16).
  const designAssetIds = Array.from(new Set(rows.map((i) => i.designAssetId).filter((id): id is string => !!id)));
  const designs = designAssetIds.length
    ? await db.select().from(schema.designAssets).where(inArray(schema.designAssets.id, designAssetIds))
    : [];
  const designById = new Map(designs.map((d) => [d.id, d]));
  const previewByPath = new Map(
    await Promise.all(
      designs.map(async (d) => [d.storagePath, await signDesignUrl(d.storagePath, EMAIL_PREVIEW_TTL_SECONDS)] as const),
    ),
  );

  const base = (process.env.APP_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const contact = order.email ?? order.phone ?? '';
  const trackUrl = `${base}/track?number=${encodeURIComponent(order.orderNumber)}&contact=${encodeURIComponent(contact)}`;

  return {
    order,
    items: rows.map((i) => ({
      productTitle: i.productTitle,
      variantTitle: i.variantTitle,
      quantity: i.quantity,
      totalAmount: i.totalAmount,
      placement: i.placement,
      designPreviewUrl: i.designAssetId
        ? previewByPath.get(designById.get(i.designAssetId)?.storagePath ?? '') ?? null
        : null,
    })),
    trackUrl,
  };
}

/**
 * Fire-and-forget an order email from inside a transition. Mail must never add latency to, or
 * fail, an admin action or a webhook ack — the order has already committed by this point.
 */
export function mailDetached(send: () => Promise<SendEmailResult>, log?: Logger): void {
  void send().catch((err) => log?.error(err));
}

/** Latest shipment on an order, for the shipped and delivered mails. */
export async function latestFulfillment(orderId: string) {
  if (!db) return null;
  const [row] = await db
    .select()
    .from(schema.fulfillments)
    .where(eq(schema.fulfillments.orderId, orderId))
    .limit(1);
  return row ?? null;
}
