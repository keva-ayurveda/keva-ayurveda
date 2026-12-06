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
import { z } from 'zod';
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
export const ORDER_NOTIFICATIONS = [
  'order_confirmed',
  'order_shipped',
  'out_for_delivery',
  'order_delivered',
  'order_cancelled',
  'refund_initiated',
  'cod_confirm',
] as const;
export type OrderNotification = (typeof ORDER_NOTIFICATIONS)[number];

/**
 * Maps our internal event to the approved template name + language in the WABA. The approved
 * texts are recorded in docs/whatsapp-templates.md; scripts/whatsapp-templates.mjs creates them.
 */
export const TEMPLATES: Record<OrderNotification, { name: string; language: string }> = {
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
const ORIGIN_LABEL = process.env.WHATSAPP_ORIGIN_LABEL || 'warehouse';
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

// ---------- which events send (settings key whatsapp_order_events) ----------

export const WHATSAPP_ORDER_EVENTS_KEY = 'whatsapp_order_events';

export const whatsappOrderEventsSchema = z.array(z.enum(ORDER_NOTIFICATIONS));

/** Every event sends unless the store switches some off, so a store that never opens the setting keeps today's behaviour. */
export const DEFAULT_WHATSAPP_ORDER_EVENTS: OrderNotification[] = [...ORDER_NOTIFICATIONS];

/** The stored list, de-duplicated and in canonical order; anything malformed falls back to all events. */
export function parseWhatsAppOrderEvents(value: unknown): OrderNotification[] {
  const parsed = whatsappOrderEventsSchema.safeParse(value);
  if (!parsed.success) return [...DEFAULT_WHATSAPP_ORDER_EVENTS];
  return ORDER_NOTIFICATIONS.filter((e) => parsed.data.includes(e));
}

export async function loadWhatsAppOrderEvents(): Promise<OrderNotification[]> {
  if (!db) return [...DEFAULT_WHATSAPP_ORDER_EVENTS];
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, WHATSAPP_ORDER_EVENTS_KEY))
    .limit(1);
  return row ? parseWhatsAppOrderEvents(row.value) : [...DEFAULT_WHATSAPP_ORDER_EVENTS];
}

/**
 * The event list for a send. A failed settings read must not stop order updates, so it falls back
 * to every event (the behaviour before the setting existed) and says so.
 */
async function sendingEvents(): Promise<OrderNotification[]> {
  try {
    return await loadWhatsAppOrderEvents();
  } catch (err) {
    console.warn('whatsapp order events: settings read failed, sending all events', errorCodeOf(err));
    return [...DEFAULT_WHATSAPP_ORDER_EVENTS];
  }
}

/** Postgres SQLSTATE of a query error (postgres-js puts it on `code`; wrappers on `cause.code`). */
function errorCodeOf(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = e?.code ?? e?.cause?.code;
  return typeof code === 'string' ? code : undefined;
}

/** 42P01 undefined_table: a migration not yet applied on this database. */
const isMissingTable = (err: unknown) => errorCodeOf(err) === '42P01';

/**
 * Why a send was skipped. Codes go in NotifyResult.reason and notification_log.error_code; the
 * text beside each is what staff read in the order's WhatsApp card (error_message).
 * Only reasons staff can act on are logged; "WhatsApp isn't configured" is environment noise.
 */
export const SKIP_REASONS = {
  no_phone: 'No usable phone number on the order.',
  declined_at_checkout: 'The customer did not opt in to WhatsApp updates at checkout.',
  opted_out: 'The customer replied STOP. They can reply START to receive updates again.',
  event_disabled: 'This update is switched off in Settings → WhatsApp order updates.',
  not_allowlisted: 'The number is not in WHATSAPP_TEST_RECIPIENTS (test mode).',
} as const;
export type SkipReason = keyof typeof SKIP_REASONS;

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
export function clean(value: string, maxLength = MAX_PARAM_LENGTH): string {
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
    const template = TEMPLATES[event];
    const scope = opts.dedupeSuffix ? `${event}:${opts.dedupeSuffix}` : event;
    const baseKey = `${order.id}:${scope}`;
    const dedupeKey = opts.resend ? `${baseKey}:resend:${new Date().toISOString()}` : baseKey;
    const skip = (reason: SkipReason) =>
      logSkip({
        order,
        event,
        template: template.name,
        // The raw number when it couldn't be normalized, so staff can see what was wrong with it.
        recipient: recipient ?? order.phone ?? addr.phone ?? '',
        baseKey,
        reason,
        resend: !!opts.resend,
      });

    // The store's list of events that send automatically. A deliberate staff Resend is not
    // automatic, so it goes out even for an event the store has switched off.
    if (!opts.resend && !(await sendingEvents()).includes(event)) return skip('event_disabled');

    if (!recipient) return skip('no_phone');

    // Consent is checked at three levels. The order-level snapshot is what the customer chose at
    // checkout and covers guests, who have no profile at all. A STOP reply then opts the phone out
    // (whatsapp_opt_outs, which works for guests too) and the matching profiles; either overrides
    // the snapshot for future messages until the customer replies START.
    if (!order.whatsappOptIn) return skip('declined_at_checkout');

    let customerName = addr.name ?? null;
    if (order.customerId) {
      const [profile] = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.id, order.customerId))
        .limit(1);
      if (profile && !profile.whatsappOptIn) return skip('opted_out');
      customerName = customerName ?? profile?.fullName ?? null;
    }

    if (await isPhoneOptedOut(recipient)) return skip('opted_out');

    if (!isAllowedRecipient(recipient)) return skip('not_allowlisted');

    const built = await buildParams(event, order, items, customerName, opts.refundAmount);
    if (!built) return { outcome: 'skipped', reason: `no parameters for ${event}` };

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
 * Record a skipped send so staff can see why a customer heard nothing.
 *
 * Dedupe scheme: a skip never takes the real key (`<orderId>:<event>[:suffix]`). It is written
 * as `<realKey>:skipped:<ISO time>`, so a later legitimate send (after START, after the event is
 * switched back on, after the allowlist is lifted) still claims the real key and goes out. To
 * stop a repeating trigger (tracking polls) from piling up rows, a skip is written only when the
 * real key is unused and no earlier skip for the same key has the same reason. A Resend always
 * logs its skip, since a person asked for it.
 */
async function logSkip(input: {
  order: OrderRow;
  event: OrderNotification;
  template: string;
  recipient: string;
  baseKey: string;
  reason: SkipReason;
  resend: boolean;
}): Promise<NotifyResult> {
  const result: NotifyResult = { outcome: 'skipped', reason: input.reason };
  if (!db) return result;
  // The skip is decided; failing to record it must not turn it into a 'failed' send.
  try {
    return await writeSkip(input, result);
  } catch {
    return result;
  }
}

async function writeSkip(input: Parameters<typeof logSkip>[0], result: NotifyResult): Promise<NotifyResult> {
  if (!db) return result;
  if (!input.resend) {
    const [sent] = await db
      .select({ id: schema.notificationLog.id })
      .from(schema.notificationLog)
      .where(eq(schema.notificationLog.dedupeKey, input.baseKey))
      .limit(1);
    // Already sent (or attempted) under the real key: this call is a repeat, not news.
    if (sent) return { outcome: 'duplicate', reason: 'already sent for this order + event' };
    const [earlier] = await db
      .select({ id: schema.notificationLog.id })
      .from(schema.notificationLog)
      .where(
        and(
          eq(schema.notificationLog.orderId, input.order.id),
          like(schema.notificationLog.dedupeKey, `${skippedKeyPrefix(input.baseKey)}%`),
          eq(schema.notificationLog.errorCode, input.reason),
        ),
      )
      .limit(1);
    if (earlier) return result;
  }
  try {
    await db.insert(schema.notificationLog).values({
      orderId: input.order.id,
      customerId: input.order.customerId,
      channel: 'whatsapp',
      template: input.template,
      recipient: input.recipient,
      status: 'skipped',
      errorCode: input.reason,
      errorMessage: SKIP_REASONS[input.reason],
      payload: { event: input.event, reason: input.reason },
      dedupeKey: skippedDedupeKey(input.baseKey),
    });
  } catch {
    // Two skips in the same millisecond collide on the key; one row is enough.
  }
  return result;
}

/** Prefix shared by every skip row for one real dedupe key. */
export function skippedKeyPrefix(baseKey: string): string {
  return `${baseKey}:skipped:`;
}

/** Key for one skip row: never equal to the real key, so it can't block a later send. */
export function skippedDedupeKey(baseKey: string, at: Date = new Date()): string {
  return `${skippedKeyPrefix(baseKey)}${at.toISOString()}`;
}

/**
 * Positional {{1}}..{{n}} variables per template. These must match the APPROVED template body
 * exactly in count and order — Meta rejects a mismatch with error 132000, it does not truncate.
 * docs/whatsapp-templates.md records each body; notifications.test.ts pins the count and order.
 */
export async function buildParams(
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
 * True when this (normalized) phone replied STOP and hasn't replied START since.
 *
 * If whatsapp_opt_outs doesn't exist yet (migration 0007 not applied) nobody can be in it, so the
 * send proceeds on the profile flag alone, as before the table. Any other read error throws: the
 * caller reports 'failed' without claiming the dedupe key, so we never message a phone whose
 * opt-out we couldn't check, and a later trigger or Resend can still send.
 */
export async function isPhoneOptedOut(phone: string): Promise<boolean> {
  if (!db) return false;
  try {
    const [row] = await db
      .select({ phone: schema.whatsappOptOuts.phone })
      .from(schema.whatsappOptOuts)
      .where(eq(schema.whatsappOptOuts.phone, phone))
      .limit(1);
    return !!row;
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    console.warn('whatsapp_opt_outs table missing: apply migration 0007; checking profile opt-outs only');
    return false;
  }
}

/**
 * Honour an inbound opt-out keyword. Keyed on the phone number rather than a customer id — the
 * sender may be a guest who has only ever ordered without an account. Records the phone in
 * whatsapp_opt_outs (what guests rely on) and flags any matching profiles.
 */
export async function applyOptOut(fromPhone: string): Promise<boolean> {
  if (!db) return false;
  const normalized = normalizePhone(fromPhone);
  if (!normalized) return false;
  const now = new Date();
  // Profiles first: they work even before migration 0007 creates whatsapp_opt_outs, so a STOP is
  // never lost to a missing table. Stored phones are unnormalized user input; match on the
  // 10-digit national portion.
  const national = normalized.slice(-10);
  await db
    .update(schema.profiles)
    .set({ whatsappOptIn: false, whatsappOptOutAt: now })
    .where(and(like(schema.profiles.phone, `%${national}`), eq(schema.profiles.whatsappOptIn, true)));
  await db
    .insert(schema.whatsappOptOuts)
    .values({ phone: normalized, optedOutAt: now, source: 'whatsapp_keyword' })
    .onConflictDoUpdate({
      target: schema.whatsappOptOuts.phone,
      set: { optedOutAt: now, source: 'whatsapp_keyword' },
    });
  return true;
}

/**
 * Undo a STOP: an inbound START removes the phone's opt-out and re-enables matching profiles.
 * Returns true when there was an opt-out to undo.
 */
export async function applyOptIn(fromPhone: string): Promise<boolean> {
  if (!db) return false;
  const normalized = normalizePhone(fromPhone);
  if (!normalized) return false;
  // Profiles first, as in applyOptOut: they don't depend on migration 0007.
  const national = normalized.slice(-10);
  const profiles = await db
    .update(schema.profiles)
    .set({ whatsappOptIn: true, whatsappOptOutAt: null })
    .where(and(like(schema.profiles.phone, `%${national}`), eq(schema.profiles.whatsappOptIn, false)))
    .returning({ id: schema.profiles.id });
  const removed = await db
    .delete(schema.whatsappOptOuts)
    .where(eq(schema.whatsappOptOuts.phone, normalized))
    .returning({ phone: schema.whatsappOptOuts.phone });
  return removed.length > 0 || profiles.length > 0;
}

/** Inbound texts (trimmed, lower-cased) that opt a phone out of WhatsApp updates. */
export const OPT_OUT_KEYWORDS = ['stop', 'unsubscribe', 'optout', 'opt out'];
/** Inbound texts (trimmed, lower-cased) that undo an opt-out. Must not overlap OPT_OUT_KEYWORDS. */
export const OPT_IN_KEYWORDS = ['start', 'unstop', 'subscribe'];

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
