/**
 * Customer notification dispatch (Backend §3.7). Sits between the order state machine and the
 * WhatsApp adapter so send sites stay one line and every attempt is logged.
 *
 * Two rules hold everywhere in here:
 *   1. Never throw. Every caller is inside an order transition — a messaging outage must not
 *      fail a payment confirmation or a shipment booking.
 *   2. Log before sending. The unique dedupe_key insert is what makes sends idempotent, so a
 *      double-clicked admin button or a replayed webhook can't message a customer twice.
 */
import { and, desc, eq, like } from 'drizzle-orm';
import { db, schema } from '@store/db';
import {
  WhatsAppError,
  explainErrorCode,
  isAllowedRecipient,
  normalizePhone,
  sendTemplate,
  whatsappConfigured,
  whatsappTestModeActive,
} from './whatsapp';

/** Order lifecycle moments a customer hears about. One approved template each. */
export type OrderNotification =
  | 'order_confirmed'
  | 'order_shipped'
  | 'out_for_delivery'
  | 'order_delivered'
  | 'order_cancelled'
  | 'refund_initiated'
  | 'cod_confirm';

/** Maps our internal event to the approved template name + language in the WABA. */
const TEMPLATES: Record<OrderNotification, { name: string; language: string }> = {
  order_confirmed: { name: 'order_confirmation', language: 'en_US' },
  order_shipped: { name: 'delivery_update', language: 'en_US' },
  out_for_delivery: { name: 'out_for_delivery', language: 'en_US' },
  order_delivered: { name: 'order_delivered', language: 'en_US' },
  order_cancelled: { name: 'order_cancelled', language: 'en_US' },
  refund_initiated: { name: 'refund_initiated', language: 'en_US' },
  cod_confirm: { name: 'cod_confirm', language: 'en_US' },
};

/** Business days quoted to the customer for money going back to their payment method. */
const REFUND_WINDOW_DAYS = '5-7';

/** Where we ship from, as it reads inside "has left our {{3}}". */
const ORIGIN_LABEL = process.env.WHATSAPP_ORIGIN_LABEL ?? 'warehouse';
/** Days from dispatch used for the estimated-delivery line when the carrier hasn't given one. */
const DEFAULT_DELIVERY_DAYS = 5;

export interface NotifyResult {
  outcome: 'sent' | 'duplicate' | 'skipped' | 'failed' | 'not_configured' | 'missing';
  reason?: string;
  messageId?: string;
}

export interface NotifyOptions {
  /** Deliberate admin re-send — bypasses the dedupe guard entirely. */
  resend?: boolean;
  /** Refund amount in paise; defaults to the order total (a full refund). */
  refundAmount?: number;
  /**
   * Extra dedupe scope for events that can legitimately recur on one order. Partial refunds are
   * the case that matters: without this the second refund on an order would be swallowed as a
   * duplicate and the customer would never hear about it.
   */
  dedupeSuffix?: string;
}

/**
 * Hard cap on a UTILITY template text parameter. Meta rejects the whole send with error 100 if
 * any parameter exceeds this — it does not truncate for you. Product titles blow past it easily,
 * so every parameter goes through clean() rather than being interpolated raw.
 */
const MAX_PARAM_LENGTH = 30;

/**
 * Template variables must be single-line: WhatsApp rejects newlines, tabs and runs of 4+ spaces
 * inside a parameter (error 132000). Product titles routinely contain all three.
 */
function clean(value: string, maxLength = MAX_PARAM_LENGTH): string {
  const flat = value.replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, ' ').trim();
  return flat.length > maxLength ? `${flat.slice(0, maxLength - 1).trimEnd()}…` : flat;
}

/** Paise → "₹1,299". Whole rupees — order totals in paise always divide cleanly here. */
function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function addDays(from: Date, days: number): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * "1 item" / "3 items", for the "We'll start getting {{4}} ready to ship" slot.
 *
 * Product titles can't go here: one long brand-prefixed title alone is already over the 30-character
 * parameter limit, and a mid-word truncation reads worse than a count. The customer knows what
 * they ordered — the Track button carries the detail.
 */
function describeItems(items: { quantity: number }[]): string {
  const count = items.reduce((sum, i) => sum + i.quantity, 0);
  if (!count) return 'your order';
  return count === 1 ? '1 item' : `${count} items`;
}

function firstNameOf(full: string | null | undefined, fallback = 'there'): string {
  const name = full?.trim().split(/\s+/)[0];
  return name && name.length > 1 ? name : fallback;
}

interface ShippingAddressJson {
  name?: string;
  phone?: string;
}

/**
 * Send one order notification. Safe to call more than once for the same (order, event) — the
 * second call returns 'duplicate' without contacting Meta.
 *
 * `resend` bypasses the dedupe guard for a deliberate admin re-send.
 */
export async function notifyOrderEvent(
  orderId: string,
  event: OrderNotification,
  opts: NotifyOptions = {},
): Promise<NotifyResult> {
  try {
    if (!db) return { outcome: 'missing', reason: 'database not configured' };
    if (!whatsappConfigured) return { outcome: 'not_configured', reason: 'whatsapp_not_configured' };

    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1);
    if (!order) return { outcome: 'missing', reason: 'order not found' };

    const items = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id));

    const addr = (order.shippingAddress ?? {}) as ShippingAddressJson;
    const recipient = normalizePhone(order.phone ?? addr.phone);
    if (!recipient) return { outcome: 'skipped', reason: 'no usable phone number' };

    // Consent is checked at two levels. The order-level snapshot is what the customer chose at
    // checkout and covers guests, who have no profile at all. The profile flag is a later,
    // account-wide opt-out (a STOP reply) and overrides the snapshot for future messages.
    if (!order.whatsappOptIn) {
      return { outcome: 'skipped', reason: 'customer declined WhatsApp updates at checkout' };
    }

    let customerName = addr.name ?? null;
    if (order.customerId) {
      const [profile] = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.id, order.customerId))
        .limit(1);
      if (profile && !profile.whatsappOptIn) return { outcome: 'skipped', reason: 'customer opted out' };
      customerName = customerName ?? profile?.fullName ?? null;
    }

    if (!isAllowedRecipient(recipient)) {
      return { outcome: 'skipped', reason: 'recipient not in WHATSAPP_TEST_RECIPIENTS allowlist' };
    }

    const built = await buildParams(event, order, items, customerName, opts.refundAmount);
    if (!built) return { outcome: 'skipped', reason: `no parameters for ${event}` };

    const template = TEMPLATES[event];
    const scope = opts.dedupeSuffix ? `${event}:${opts.dedupeSuffix}` : event;
    const dedupeKey = opts.resend
      ? `${order.id}:${scope}:resend:${new Date().toISOString()}`
      : `${order.id}:${scope}`;

    // Insert first: the unique violation IS the idempotency check.
    let logId: string;
    try {
      const [row] = await db
        .insert(schema.notificationLog)
        .values({
          orderId: order.id,
          customerId: order.customerId,
          channel: 'whatsapp',
          template: template.name,
          recipient,
          status: 'queued',
          payload: { event, params: built.bodyParams, testMode: whatsappTestModeActive },
          dedupeKey,
        })
        .returning({ id: schema.notificationLog.id });
      logId = row!.id;
    } catch {
      return { outcome: 'duplicate', reason: 'already sent for this order + event' };
    }

    try {
      const result = await sendTemplate({
        to: recipient,
        template: template.name,
        languageCode: template.language,
        bodyParams: built.bodyParams,
        buttonUrlParam: built.buttonUrlParam,
      });
      await db
        .update(schema.notificationLog)
        .set({
          status: 'sent',
          providerMessageId: result.messageId,
          sentAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.notificationLog.id, logId));

      await db.insert(schema.orderEvents).values({
        orderId: order.id,
        type: 'notification_sent',
        message: `WhatsApp · ${template.name} → ${recipient}`,
        actor: 'system',
        data: { event, template: template.name, messageId: result.messageId },
      });

      return { outcome: 'sent', messageId: result.messageId };
    } catch (err) {
      const code = err instanceof WhatsAppError ? err.code : 'unknown';
      const detail =
        err instanceof WhatsAppError ? (err.details ?? explainErrorCode(err.code)) : String(err);
      await db
        .update(schema.notificationLog)
        .set({
          status: 'failed',
          errorCode: code,
          errorMessage: `${err instanceof Error ? err.message : String(err)} — ${detail}`.slice(0, 800),
          updatedAt: new Date(),
        })
        .where(eq(schema.notificationLog.id, logId));
      return { outcome: 'failed', reason: `${code}: ${detail}` };
    }
  } catch (err) {
    // Last-resort guard: this function is called from inside order transitions and must not throw.
    return { outcome: 'failed', reason: err instanceof Error ? err.message : String(err) };
  }
}

type OrderRow = typeof schema.orders.$inferSelect;
type OrderItemRow = typeof schema.orderItems.$inferSelect;

/**
 * Positional {{1}}..{{n}} variables per template. These must match the APPROVED template body
 * exactly in count and order — Meta rejects a mismatch with error 132000, it does not truncate.
 */
async function buildParams(
  event: OrderNotification,
  order: OrderRow,
  items: OrderItemRow[],
  customerName: string | null,
  refundAmount?: number,
): Promise<{ bodyParams: string[]; buttonUrlParam?: string } | null> {
  const name = clean(firstNameOf(customerName));
  /**
   * Suffix for the templates whose Track button is `.../track?number={{1}}`. The /track page
   * pre-fills the order number and still asks for the customer's phone before revealing
   * anything — so this link is safe to put in a message that could be forwarded.
   */
  const trackParam = encodeURIComponent(order.orderNumber);

  if (event === 'order_confirmed') {
    // "Hi {{1}}, thank you for your {{2}}! Your order number is {{3}}. We'll start getting {{4}}
    //  ready to ship. Estimated delivery: {{5}}"
    const placed = order.placedAt ?? order.createdAt;
    return {
      bodyParams: [
        name,
        order.paymentMethod === 'cod' ? 'Cash on Delivery order' : 'purchase',
        clean(order.orderNumber),
        clean(describeItems(items)),
        formatDate(addDays(new Date(placed), DEFAULT_DELIVERY_DAYS)),
      ],
      buttonUrlParam: trackParam,
    };
  }

  if (event === 'order_shipped') {
    // "Hi {{1}}, your order {{2}} has left our {{3}} and is on its way to you! Your tracking ID
    //  is {{4}}."
    const fulfillment = await latestFulfillment(order.id);
    return {
      bodyParams: [
        name,
        clean(order.orderNumber),
        clean(ORIGIN_LABEL),
        clean(fulfillment?.trackingNumber ?? 'being assigned'),
      ],
      buttonUrlParam: trackParam,
    };
  }

  if (event === 'out_for_delivery') {
    // "Your order {{1}} is out for delivery! It should arrive by {{2}}."
    return {
      bodyParams: [clean(order.orderNumber), 'today'],
      buttonUrlParam: trackParam,
    };
  }

  if (event === 'order_delivered') {
    // "Hi {{1}}, your order {{2}} has been delivered."
    return {
      bodyParams: [name, clean(order.orderNumber)],
      buttonUrlParam: trackParam,
    };
  }

  if (event === 'order_cancelled') {
    // "Hi {{1}}, your order {{2}} has been cancelled. ... within {{3}} business days."
    return {
      bodyParams: [name, clean(order.orderNumber), REFUND_WINDOW_DAYS],
    };
  }

  if (event === 'refund_initiated') {
    // "Hi {{1}}, we have initiated a refund of {{2}} for your order {{3}} ... {{4}} business days."
    // Falls back to the order total for a full refund when no explicit amount is passed.
    return {
      bodyParams: [
        name,
        formatInr(refundAmount ?? order.totalAmount),
        clean(order.orderNumber),
        REFUND_WINDOW_DAYS,
      ],
    };
  }

  if (event === 'cod_confirm') {
    // "Hi {{1}}, please confirm your Cash on Delivery order {{2}} for {{3}}."
    // Quick-reply buttons carry no parameters — passing one would be rejected as 132000.
    return {
      bodyParams: [name, clean(order.orderNumber), formatInr(order.totalAmount)],
    };
  }

  return null;
}

async function latestFulfillment(orderId: string) {
  if (!db) return null;
  const [row] = await db
    .select()
    .from(schema.fulfillments)
    .where(eq(schema.fulfillments.orderId, orderId))
    .orderBy(desc(schema.fulfillments.shippedAt))
    .limit(1);
  return row ?? null;
}

/**
 * Fire-and-forget wrapper for call sites inside a request path. The customer's message must never
 * add latency to — or fail — an admin action or a webhook ack.
 */
export function notifyOrderEventDetached(
  orderId: string,
  event: OrderNotification,
  log?: { error: (err: unknown) => void },
  opts: NotifyOptions = {},
): void {
  void notifyOrderEvent(orderId, event, opts).catch((err) => log?.error(err));
}

/** All notifications for one order, newest first — powers the admin order timeline. */
export async function listOrderNotifications(orderId: string) {
  if (!db) return [];
  return db
    .select()
    .from(schema.notificationLog)
    .where(eq(schema.notificationLog.orderId, orderId))
    .orderBy(desc(schema.notificationLog.createdAt));
}

/**
 * Apply an inbound delivery-status callback. Meta reports sent → delivered → read per message,
 * keyed only by wamid, and out-of-order retries are normal — so never walk a status backwards.
 */
const STATUS_RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3 };

export async function applyStatusCallback(
  messageId: string,
  status: string,
  opts: { errorCode?: string; errorMessage?: string } = {},
): Promise<void> {
  if (!db) return;
  const [row] = await db
    .select()
    .from(schema.notificationLog)
    .where(eq(schema.notificationLog.providerMessageId, messageId))
    .limit(1);
  if (!row) return;

  if (status === 'failed') {
    await db
      .update(schema.notificationLog)
      .set({
        status: 'failed',
        errorCode: opts.errorCode ?? null,
        errorMessage: opts.errorMessage ?? null,
        updatedAt: new Date(),
      })
      .where(eq(schema.notificationLog.id, row.id));
    return;
  }

  if ((STATUS_RANK[status] ?? -1) <= (STATUS_RANK[row.status] ?? -1)) return;

  const now = new Date();
  await db
    .update(schema.notificationLog)
    .set({
      status: status as 'sent' | 'delivered' | 'read',
      // 'delivered' and 'read' often arrive in the same second and can be processed out of order.
      // When 'read' wins, the rejected 'delivered' would leave delivered_at null forever — but a
      // read message was necessarily delivered, so backfill it rather than show a false gap.
      deliveredAt: status === 'delivered' || status === 'read' ? (row.deliveredAt ?? now) : row.deliveredAt,
      readAt: status === 'read' ? now : row.readAt,
      updatedAt: now,
    })
    .where(eq(schema.notificationLog.id, row.id));
}

/**
 * Honour an inbound opt-out keyword. Matches on the phone number rather than a customer id —
 * the sender may be a guest who has only ever ordered without an account.
 */
export async function applyOptOut(fromPhone: string): Promise<boolean> {
  if (!db) return false;
  const normalized = normalizePhone(fromPhone);
  if (!normalized) return false;
  // Stored phones are unnormalized user input; match on the 10-digit national portion.
  const national = normalized.slice(-10);
  const result = await db
    .update(schema.profiles)
    .set({ whatsappOptIn: false, whatsappOptOutAt: new Date() })
    .where(and(like(schema.profiles.phone, `%${national}`), eq(schema.profiles.whatsappOptIn, true)))
    .returning({ id: schema.profiles.id });
  return result.length > 0;
}

export const OPT_OUT_KEYWORDS = ['stop', 'unsubscribe', 'optout', 'opt out'];

/**
 * Which order a customer's button tap refers to. A quick-reply arrives with `context.id` set to
 * the wamid of the template it answers, so the notification_log row we wrote when sending is the
 * link back to the order — the phone number alone would be ambiguous across concurrent orders.
 */
export async function resolveOrderFromMessageContext(contextMessageId: string): Promise<string | null> {
  if (!db) return null;
  const [row] = await db
    .select({ orderId: schema.notificationLog.orderId })
    .from(schema.notificationLog)
    .where(eq(schema.notificationLog.providerMessageId, contextMessageId))
    .limit(1);
  return row?.orderId ?? null;
}

/**
 * Record a COD confirm/cancel tap. Deliberately does NOT cancel the order itself — a mis-tap
 * would otherwise restock and close a live order with no human in the loop. Staff sees the
 * request on the order timeline and acts.
 */
export async function recordCodResponse(
  orderId: string,
  decision: 'confirmed' | 'cancel_requested',
): Promise<void> {
  if (!db) return;
  await db.insert(schema.orderEvents).values({
    orderId,
    type: decision === 'confirmed' ? 'cod_confirmed' : 'cod_cancel_requested',
    message:
      decision === 'confirmed'
        ? 'Customer confirmed COD order on WhatsApp'
        : 'Customer requested cancellation on WhatsApp · needs staff action',
    actor: 'customer',
  });
}
