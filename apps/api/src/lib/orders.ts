/**
 * Shared order helpers used by checkout, the Razorpay webhook and admin. `confirmOrderPaid` is the
 * single idempotent "payment confirmed" transition (Backend §8, §12) — safe to call from both the
 * verified webhook and the client callback; it only acts while payment_status is still 'pending'.
 */
import { z } from 'zod';
import { db, schema } from '@store/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { formatOrderNumber } from '@store/core';
import { brand } from './brand';
import { commitStock } from './inventory';
import { sendOrderConfirmation } from './emails/order-confirmation';
import { notifyOrderEventDetached } from './notifications';
import { sendPurchaseEventDetached } from './meta-capi';
import { captureOrderConfirmedDetached } from './posthog';
import { CART_PREVIEW_TTL_SECONDS, signDesignUrl } from './design-assets';

export const addressSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(6).max(20),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).nullable().optional(),
  city: z.string().min(1).max(80),
  state: z.string().min(1).max(80),
  pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code'),
  country: z.string().default('IN'),
});
export type AddressInput = z.infer<typeof addressSchema>;

// PIN-code serviceability (Backend §9 step 2) lives in ./serviceability — it is carrier-backed
// (Delhivery) rather than a format check, and needs caching + fail-open handling.

let sequenceReady = false;
/** Lazily create the order-number sequence (idempotent). "ORD-1001" style (Backend §4.5). */
export async function ensureOrderSequence(): Promise<void> {
  if (sequenceReady || !db) return;
  await db.execute(sql`create sequence if not exists order_seq start ${brand.orderStart}`);
  sequenceReady = true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function nextOrderNumber(tx: Tx): Promise<string> {
  const rows = (await tx.execute(sql`select nextval('order_seq') as n`)) as unknown as {
    n: number | string;
  }[];
  return formatOrderNumber(Number(rows[0]!.n), brand.orderPrefix);
}

/**
 * Idempotent payment-confirmed transition, called by the verified webhook and (optimistically)
 * by the client verify callback. For prepaid this is the full amount — pending → paid, reserved
 * stock committed, sale final. For a COD order gated behind an advance (Backend §9) it is only
 * the token payment — pending → cod_pending, i.e. "confirmed, remainder due in cash" — so stock
 * stays merely reserved and is committed later at actual delivery (tracking.ts / admin.ts
 * deliver handler), exactly as an un-gated COD order always has.
 */
export async function confirmOrderPaid(
  orderId: string,
  opts: {
    providerPaymentId?: string;
    method?: string;
    raw?: unknown;
    log?: { info: (msg: string) => void; error: (err: unknown) => void };
  } = {},
): Promise<'confirmed' | 'noop' | 'missing'> {
  if (!db) return 'missing';
  let confirmedMethod: 'prepaid' | 'cod' | null = null;
  const result = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .for('update')
      .limit(1);
    if (!order) return 'missing';
    if (order.paymentStatus !== 'pending') return 'noop'; // already paid/failed/void — idempotent

    const isCod = order.paymentMethod === 'cod';
    if (!isCod) {
      const items = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));
      for (const it of items) {
        if (it.variantId) await commitStock(tx, it.variantId, it.quantity);
      }
    }

    await tx
      .update(schema.orders)
      .set({
        paymentStatus: isCod ? 'cod_pending' : 'paid',
        placedAt: order.placedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.orders.id, order.id));

    await tx
      .update(schema.payments)
      .set({
        status: 'captured',
        providerPaymentId: opts.providerPaymentId ?? null,
        method: opts.method ?? null,
        capturedAt: new Date(),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        raw: (opts.raw as any) ?? null,
      })
      .where(eq(schema.payments.orderId, order.id));

    await tx.insert(schema.orderEvents).values({
      orderId: order.id,
      type: 'payment_captured',
      message: isCod ? 'COD advance payment confirmed' : 'Payment confirmed',
      actor: 'system',
    });

    if (order.cartId) {
      await tx
        .update(schema.carts)
        .set({ status: 'converted', updatedAt: new Date() })
        .where(eq(schema.carts.id, order.cartId));
    }
    confirmedMethod = order.paymentMethod;
    return 'confirmed';
  });

  // Confirmation goes out only on the transition, after it has committed — so the webhook and the
  // client callback racing each other still produce exactly one email, and a rolled-back
  // transaction produces none. Fire-and-forget: a mail failure must not fail a paid order.
  if (result === 'confirmed') {
    void sendOrderConfirmation(orderId, opts.log).catch((err) => opts.log?.error(err));
    // COD gets the confirm-with-buttons template instead of a plain confirmation: the tap is
    // what cuts RTO, and two messages back to back reads as spam.
    notifyOrderEventDetached(orderId, confirmedMethod === 'cod' ? 'cod_confirm' : 'order_confirmed', opts.log);
    /**
     * Conversions are reported from here rather than from checkout, because here is the only
     * place a payment is known to have succeeded — and `result === 'confirmed'` is reached
     * exactly once even when the webhook and the client callback race, so Meta gets one
     * Purchase per order however the payment was confirmed. This now includes COD orders gated
     * behind an advance, since placing one is no longer synchronous — it isn't a real
     * conversion until that advance actually clears.
     *
     * No ClientContext on purpose. This runs under a Razorpay webhook as often as not, where
     * the request IP and user-agent belong to Razorpay; sending those as the customer's would
     * be worse than sending nothing, because Meta would match real people to a datacentre.
     * The hashed email and phone on the order carry the match instead.
     */
    sendPurchaseEventDetached(orderId, {}, opts.log);
    // The browser's order_placed can be lost (tab closed after paying); this one cannot.
    captureOrderConfirmedDetached(orderId, opts.log);
  }
  return result;
}

export interface SerializeOrderOpts {
  includeCustomer?: boolean;
}

/** Compose an order with its items, fulfillments, events and a payment summary (no raw payloads). */
export async function serializeOrder(orderId: string, opts: SerializeOrderOpts = {}) {
  if (!db) return null;
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, orderId))
    .limit(1);
  if (!order) return null;
  const rawItems = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));
  const designAssetIds = Array.from(
    new Set(rawItems.map((i) => i.designAssetId).filter((id): id is string => !!id)),
  );
  const designAssetRows = designAssetIds.length
    ? await db.select().from(schema.designAssets).where(inArray(schema.designAssets.id, designAssetIds))
    : [];
  const designById = new Map(designAssetRows.map((d) => [d.id, d]));
  const previewByPath = new Map(
    await Promise.all(
      designAssetRows.map(
        async (d) => [d.storagePath, await signDesignUrl(d.storagePath, CART_PREVIEW_TTL_SECONDS)] as const,
      ),
    ),
  );
  const items = rawItems.map((i) => ({
    ...i,
    designPreviewUrl: i.designAssetId
      ? previewByPath.get(designById.get(i.designAssetId)?.storagePath ?? '') ?? null
      : null,
  }));
  const fulfillments = await db
    .select()
    .from(schema.fulfillments)
    .where(eq(schema.fulfillments.orderId, order.id));
  const events = await db
    .select()
    .from(schema.orderEvents)
    .where(eq(schema.orderEvents.orderId, order.id));
  const payments = await db
    .select({
      id: schema.payments.id,
      provider: schema.payments.provider,
      amount: schema.payments.amount,
      status: schema.payments.status,
      method: schema.payments.method,
      capturedAt: schema.payments.capturedAt,
    })
    .from(schema.payments)
    .where(eq(schema.payments.orderId, order.id));
  const returns = await db
    .select({
      id: schema.returnRequests.id,
      status: schema.returnRequests.status,
      reason: schema.returnRequests.reason,
      refundAmount: schema.returnRequests.refundAmount,
      waybill: schema.returnRequests.waybill,
      trackingUrl: schema.returnRequests.trackingUrl,
      requestedAt: schema.returnRequests.requestedAt,
    })
    .from(schema.returnRequests)
    .where(eq(schema.returnRequests.orderId, order.id));

  // Surfaced so admin can explain why WhatsApp updates are being skipped instead of looking
  // like they silently failed. Guests have no profile, so they are never "opted out".
  let customerOptedOutOfWhatsapp = false;
  if (order.customerId) {
    const [profile] = await db
      .select({ whatsappOptIn: schema.profiles.whatsappOptIn })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, order.customerId))
      .limit(1);
    customerOptedOutOfWhatsapp = profile ? !profile.whatsappOptIn : false;
  }

  return {
    ...order,
    items,
    fulfillments,
    events: events.sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt)),
    payments,
    returns,
    customerOptedOutOfWhatsapp,
  };
}
