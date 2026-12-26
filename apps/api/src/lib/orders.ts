/**
 * Shared order helpers used by checkout, the Razorpay webhook and admin. `confirmOrderPaid` is the
 * single idempotent "payment confirmed" transition (Backend §8, §12) — safe to call from both the
 * verified webhook and the client callback; it only acts while payment_status is still 'pending'.
 */
import { z } from 'zod';
import { db, schema } from '@store/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { formatOrderNumber } from '@store/core';
import { brand } from './brand';
import { commitStock, restoreExpiredReservation, wasReservationExpired, type DbTx } from './inventory';
import { heldUnits } from './inventory-rules';
import { prescriptionHold, type PrescriptionHold } from './prescriptions';
import { sendOrderConfirmation } from './emails/order-confirmation';
import { notifyOrderEventDetached } from './notifications';
import { sendPurchaseEventDetached } from './meta-capi';
import { captureOrderConfirmedDetached } from './posthog';
import { normalizePhone } from './phone';
import { zPersonName, zPhoneE164, zPincode, zText } from './validators';
import { redeemDiscount } from './discount-redemptions';

/**
 * A phone number as customers type it, stored as E.164 ("+919876543210"). Normalising on the way
 * in means every consumer — WhatsApp, SMS, Meta matching, order lookup — sees one shape, and a
 * value that can't be a real number is rejected at the form instead of failing at the courier.
 */
export const phoneSchema = zPhoneE164;

/** The checkout's address, with the same rules the storefront checks before sending (lib/validators.ts). */
export const addressSchema = z.object({
  name: zPersonName,
  phone: phoneSchema,
  line1: zText(200, { min: 3 }),
  line2: z.string().trim().max(200).nullable().optional(),
  city: zText(80, { min: 2 }),
  state: zText(80),
  pincode: zPincode,
  country: z.string().default('IN'),
});
export type AddressInput = z.infer<typeof addressSchema>;

// PIN-code serviceability (Backend §9 step 2) lives in ./serviceability — it is carrier-backed
// (lib/carrier.ts) rather than a format check, and needs caching + fail-open handling.

let sequenceReady = false;
/** Lazily create the order-number sequence (idempotent). "ORD-1001" style (Backend §4.5). */
export async function ensureOrderSequence(): Promise<void> {
  if (sequenceReady || !db) return;
  // Checked first: CREATE needs rights on the schema even when the sequence exists, and the API's own
  // database role (packages/db/sql/09_least_privilege.sql) has none.
  const [found] = (await db.execute(sql`select to_regclass('public.order_seq') is not null as ok`)) as unknown as { ok: boolean }[];
  if (found?.ok) {
    sequenceReady = true;
    return;
  }
  // DDL cannot take bind parameters (`start $1` is a syntax error), so the start value is inlined.
  // It is a validated integer from config, never user input; anything else falls back to 1001.
  const start = Number.isSafeInteger(Math.trunc(brand.orderStart)) ? Math.max(1, Math.trunc(brand.orderStart)) : 1001;
  await db.execute(sql`create sequence if not exists order_seq start ${sql.raw(String(start))}`);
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
 * The discount an order was priced with, read from the 'discount_applied' event checkout writes
 * (its data is the AppliedDiscount[] from @store/core, which holds at most one entry).
 */
async function appliedDiscountIdOf(tx: Tx, orderId: string): Promise<string | null> {
  const [ev] = await tx
    .select({ data: schema.orderEvents.data })
    .from(schema.orderEvents)
    .where(and(eq(schema.orderEvents.orderId, orderId), eq(schema.orderEvents.type, 'discount_applied')))
    .limit(1);
  const applied = Array.isArray(ev?.data) ? (ev!.data as { id?: unknown }[]) : [];
  const id = applied.find((d) => typeof d?.id === 'string')?.id;
  return typeof id === 'string' ? id : null;
}

/**
 * Idempotent payment-confirmed transition, called by the verified webhook and (optimistically)
 * by the client verify callback. For prepaid this is the full amount — pending → paid, reserved
 * stock committed, sale final. For a COD order gated behind an advance (Backend §9) it is only
 * the token payment — pending → cod_pending, i.e. "confirmed, remainder due in cash" — so stock
 * stays merely reserved and is committed later at actual delivery (tracking.ts / admin.ts
 * deliver handler), exactly as an un-gated COD order always has.
 *
 * `providerOrderId` is required and must be the Razorpay order id this order's payment row was
 * created with. A Razorpay signature only binds a payment to *a* Razorpay order; without this
 * check one genuinely paid ₹1 payment could be replayed to mark any other pending order paid.
 * When `amount` / `currency` are given (the gateway's view of the payment) they must match the
 * payment row too. Any mismatch returns 'mismatch' and changes nothing.
 */
export async function confirmOrderPaid(
  orderId: string,
  opts: {
    providerOrderId: string;
    providerPaymentId?: string;
    /** Paise, as reported by the gateway. */
    amount?: number;
    currency?: string;
    method?: string;
    raw?: unknown;
    log?: { info: (msg: string) => void; error: (err: unknown) => void };
  },
): Promise<'confirmed' | 'noop' | 'missing' | 'mismatch'> {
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
    // A checkout voided by the reservation-expiry job (jobs/reservations.ts) can still be paid at
    // the gateway. The money is real, so it is taken: stock is reserved again as far as it allows,
    // any shortfall is stored on its lines and the order held for staff (restoreExpiredReservation).
    const paidAfterExpiry = order.paymentStatus === 'voided' && (await wasReservationExpired(tx, order.id));
    if (order.paymentStatus !== 'pending' && !paidAfterExpiry) return 'noop'; // already paid/failed/void — idempotent

    // Bind the payment to this order: it must have been made against the Razorpay order we
    // created for it, for the amount we asked for.
    const [pay] = await tx
      .select()
      .from(schema.payments)
      .where(
        and(
          eq(schema.payments.orderId, order.id),
          eq(schema.payments.providerOrderId, opts.providerOrderId),
        ),
      )
      .limit(1);
    if (!pay) return 'mismatch';
    if (opts.amount != null && opts.amount !== pay.amount) return 'mismatch';
    if (opts.currency != null && opts.currency.toUpperCase() !== pay.currency.toUpperCase()) {
      return 'mismatch';
    }

    const isCod = order.paymentMethod === 'cod';
    if (paidAfterExpiry) await restoreExpiredReservation(tx, order.id);
    if (!isCod) {
      // Read after any restore, so a line short after expiry commits only the units it holds.
      // Variant order is the lock order the expiry job and checkout use too.
      const items = await tx
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id))
        .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
      for (const it of items) {
        const qty = heldUnits(it);
        if (it.variantId && qty > 0) {
          await commitStock(tx, it.variantId, qty, { referenceType: 'order', referenceId: order.id, orderItemId: it.id });
        }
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
      .where(eq(schema.payments.id, pay.id));

    await tx.insert(schema.orderEvents).values({
      orderId: order.id,
      type: 'payment_captured',
      message: isCod ? 'COD advance payment confirmed' : 'Payment confirmed',
      actor: 'system',
    });

    // The order is now committed, so its discount counts as used. Money has already been
    // taken at the discounted price, so an exhausted limit flags the order rather than
    // failing it (see redeemDiscount).
    const discountId = await appliedDiscountIdOf(tx, order.id);
    if (discountId) {
      const exceeded = await redeemDiscount(
        tx,
        { discountId, orderId: order.id, customerId: order.customerId, email: order.email },
        { enforce: false },
      );
      if (exceeded) {
        opts.log?.info(`discount ${discountId} over its ${exceeded} on paid order ${order.id}`);
        await tx.insert(schema.orderEvents).values({
          orderId: order.id,
          type: 'discount_limit_exceeded',
          message: `Discount used past its limit (${exceeded}) — paid before the limit was reached`,
          actor: 'system',
          data: { discountId, reason: exceeded },
        });
      }
    }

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

/** Why staff may not ship an order yet (409 `{ error }` from the fulfilment routes). */
export type FulfilmentHold = PrescriptionHold | 'stock_shortfall';

/**
 * The one hold to report, given the order's prescription hold and the units its lines are short
 * after a late payment. A rejected prescription first (the order can only be cancelled), then the
 * stock shortfall, then a prescription still awaiting review.
 */
export function fulfilmentHoldOf(rx: PrescriptionHold | null, shortUnits: number): FulfilmentHold | null {
  if (rx === 'prescription_rejected') return rx;
  if (shortUnits > 0) return 'stock_shortfall';
  return rx;
}

/** Units across an order's lines that a late payment could not reserve again. */
export async function stockShortUnits(orderId: string, reader: Pick<DbTx, 'select'> = db): Promise<number> {
  if (!reader) return 0;
  const [row] = await reader
    .select({ units: sql<number>`coalesce(sum(${schema.orderItems.stockShortQty}), 0)::int` })
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, orderId));
  return Number(row?.units ?? 0);
}

/**
 * Why an order may not be fulfilled (shipped, booked or marked delivered) yet, or null when it
 * may: its own prescription is not approved (store-operations §4), or a late payment left lines
 * short of stock (§1). `units` is the shortfall, for the message.
 */
export async function fulfilmentHold(
  orderId: string,
  reader: Pick<DbTx, 'select'> = db,
): Promise<{ error: FulfilmentHold; units: number } | null> {
  if (!reader) return null;
  const rx = await prescriptionHold(orderId, reader);
  const units = await stockShortUnits(orderId, reader);
  const error = fulfilmentHoldOf(rx, units);
  return error ? { error, units } : null;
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
  // Every child read keys off the order row alone, so they are issued together: one round trip
  // to the database instead of six in a row on the order page's critical path.
  const [items, fulfillments, events, payments, returns, profileRows] = await Promise.all([
    db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
    db.select().from(schema.fulfillments).where(eq(schema.fulfillments.orderId, order.id)),
    db.select().from(schema.orderEvents).where(eq(schema.orderEvents.orderId, order.id)),
    db
      .select({
        id: schema.payments.id,
        provider: schema.payments.provider,
        amount: schema.payments.amount,
        status: schema.payments.status,
        method: schema.payments.method,
        capturedAt: schema.payments.capturedAt,
      })
      .from(schema.payments)
      .where(eq(schema.payments.orderId, order.id)),
    db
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
      .where(eq(schema.returnRequests.orderId, order.id)),
    // Surfaced so admin can explain why WhatsApp updates are being skipped instead of looking
    // like they silently failed. Guests have no profile, so they are never "opted out".
    order.customerId
      ? db
          .select({ whatsappOptIn: schema.profiles.whatsappOptIn })
          .from(schema.profiles)
          .where(eq(schema.profiles.id, order.customerId))
          .limit(1)
      : Promise.resolve([] as { whatsappOptIn: boolean }[]),
  ]);
  const [profile] = profileRows;
  const customerOptedOutOfWhatsapp = profile ? !profile.whatsappOptIn : false;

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
