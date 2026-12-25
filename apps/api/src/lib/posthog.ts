/**
 * Server-side PostHog events — the copy of the funnel that does not depend on a browser tab.
 *
 * The storefront reports `order_placed` from the confirmation page, which only runs if the
 * shopper's browser survives the redirect after paying. Someone who pays and closes the tab,
 * or whose card is charged while their connection drops, is a real order the browser never
 * mentions. These events leave from the places that *know*: the payment-confirmed transition,
 * the Razorpay webhook, and the API's own error handler.
 *
 * Event names are distinct from the browser's on purpose (`order_confirmed`, not
 * `order_placed`), so the two never double-count in one insight. They share `order_number`,
 * which is the join key: orders present here and absent from `order_placed` are exactly the
 * orders the browser lost.
 *
 * Everything is best-effort and resolves rather than throws. A failed analytics call must
 * never fail a paid order.
 */
import { db, schema } from '@store/db';
import { eq } from 'drizzle-orm';

type Props = Record<string, unknown>;
type Log = { info: (msg: string) => void; error: (err: unknown) => void };

const KEY = process.env.POSTHOG_KEY ?? process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = (process.env.POSTHOG_HOST ?? process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com')
  .trim()
  .replace(/\/+$/, '');

/**
 * Server events have no browser distinct id, so they are keyed to the order or the route and
 * join the browser funnel through `order_number`. `$process_person_profile: false` keeps them
 * from creating a billable person profile per order.
 */
export async function captureServerEvent(
  event: string,
  distinctId: string,
  properties: Props = {},
  log?: Log,
): Promise<void> {
  if (!KEY) return;
  try {
    const res = await fetch(`${HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: KEY,
        event,
        distinct_id: distinctId,
        properties: { ...properties, source: 'server', $process_person_profile: false },
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) log?.error(new Error(`PostHog capture ${event} -> ${res.status}`));
  } catch (err) {
    log?.error(err);
  }
}

/** An order whose payment (or COD advance) has just been confirmed — the authoritative sale. */
export async function captureOrderConfirmed(orderId: string, log?: Log): Promise<void> {
  if (!KEY || !db) return;
  try {
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1);
    if (!o) return;
    await captureServerEvent(
      'order_confirmed',
      `order_${o.orderNumber}`,
      {
        order_number: o.orderNumber,
        payment_method: o.paymentMethod,
        payment_status: o.paymentStatus,
        value: o.totalAmount / 100,
        currency: o.currency,
        guest: !o.customerId,
      },
      log,
    );
  } catch (err) {
    log?.error(err);
  }
}

export function captureOrderConfirmedDetached(orderId: string, log?: Log): void {
  void captureOrderConfirmed(orderId, log);
}

/** A payment the gateway reported as failed, resolved to the order it belongs to. */
export async function capturePaymentFailed(
  providerOrderId: string,
  gateway: { code?: string; description?: string; source?: string; step?: string; reason?: string; method?: string },
  log?: Log,
): Promise<void> {
  if (!KEY || !db) return;
  try {
    const [pay] = await db
      .select({ orderId: schema.payments.orderId })
      .from(schema.payments)
      .where(eq(schema.payments.providerOrderId, providerOrderId))
      .limit(1);
    const [o] = pay
      ? await db
          .select({ orderNumber: schema.orders.orderNumber, total: schema.orders.totalAmount })
          .from(schema.orders)
          .where(eq(schema.orders.id, pay.orderId))
          .limit(1)
      : [];
    await captureServerEvent(
      'payment_failed_server',
      o ? `order_${o.orderNumber}` : `razorpay_${providerOrderId}`,
      {
        order_number: o?.orderNumber ?? null,
        value: o ? o.total / 100 : null,
        error_code: gateway.code ?? null,
        error_description: gateway.description ?? null,
        error_source: gateway.source ?? null,
        error_step: gateway.step ?? null,
        error_reason: gateway.reason ?? null,
        gateway_method: gateway.method ?? null,
      },
      log,
    );
  } catch (err) {
    log?.error(err);
  }
}

/**
 * A request that ended in a 5xx, or a webhook that could not be processed.
 *
 * Only identifiers leave the server: the route template, the error's class name and its code
 * (a Fastify `FST_ERR_*`, a Postgres SQLSTATE such as `23505`). Never the message — driver and
 * validation messages quote the offending values ("Key (email)=(…) already exists"), which would
 * put customers' personal data into a third-party analytics store. The full error stays in the
 * server log, where the logger's redaction applies.
 */
export function captureApiError(
  p: {
    route: string;
    method: string;
    status: number;
    kind?: string;
    /** `err.code`, when the error carries one. */
    code?: string | number;
    /** `err.name` / constructor name, e.g. `PostgresError`, `TypeError`. */
    errorClass?: string;
    /** @deprecated Ignored — messages can carry personal data. Pass `code`/`errorClass`. */
    message?: string;
  },
  log?: Log,
): void {
  // Codes and class names are short tokens; anything longer is not one of those and is dropped.
  const token = (v: unknown) =>
    typeof v === 'string' || typeof v === 'number'
      ? /^[\w.:-]{1,64}$/.test(String(v))
        ? String(v)
        : null
      : null;
  void captureServerEvent(
    'api_error',
    `api_${p.route}`,
    {
      route: p.route,
      method: p.method,
      status: p.status,
      kind: p.kind ?? 'unhandled',
      error_code: token(p.code),
      error_class: token(p.errorClass),
    },
    log,
  );
}

/* ───────────────────────────── appointments (clinic and service bookings) ───────────────────────────── */

/**
 * Appointment events are keyed to the appointment row (`appointment_<id>`), so created → confirmed → completed is
 * a funnel in PostHog with no browser id involved (aggregate the funnel by `properties.appointment_id`). Only
 * identifiers and categories leave: never the name, phone, email, topic or answers, which can describe a health
 * concern. The browser's appointment_* events stay separate (a visitor's view); these are the clinic's.
 */
export interface AppointmentEventRow {
  id: string;
  kind: string;
  source: string;
  /** The clinic chosen, as the admin shows it. */
  location?: string | null;
  preferredDate?: string | null;
}

function appointmentProps(row: AppointmentEventRow): Props {
  return {
    appointment_id: row.id,
    kind: row.kind,
    source: row.source,
    location: row.location ? String(row.location).slice(0, 80) : null,
    has_preferred_date: !!row.preferredDate,
  };
}

/**
 * A booking, enquiry or call-back request saved from any channel (the website forms, the site's chat, the
 * WhatsApp menu). `payment`: the booking's payment state when the channel offers a fee, `via`: which route saved it.
 */
export function captureAppointmentCreated(
  row: AppointmentEventRow,
  extra: { payment?: 'pending' | 'unpaid' | 'offered' | null; via?: string } = {},
  log?: Log,
): void {
  void captureServerEvent(
    'appointment_created',
    `appointment_${row.id}`,
    { ...appointmentProps(row), payment_state: extra.payment ?? null, via: extra.via ?? null },
    log,
  );
}

/** Staff moved an appointment on: confirmed, completed, no-show or cancelled. */
export function captureAppointmentStatusChanged(
  row: AppointmentEventRow & { createdAt?: Date | null },
  change: { from: string; to: string },
  log?: Log,
): void {
  if (change.from === change.to) return;
  void captureServerEvent(
    'appointment_status_changed',
    `appointment_${row.id}`,
    {
      ...appointmentProps(row),
      from_status: change.from,
      to_status: change.to,
      // How long the request sat before staff acted on it, in hours (one decimal). Null when unknown.
      hours_to_action: row.createdAt ? Math.round(((Date.now() - row.createdAt.getTime()) / 36e5) * 10) / 10 : null,
    },
    log,
  );
}

/**
 * The fee for an appointment: confirmed by the gateway (the authoritative sale), failed, released ("book without
 * paying") or refunded. `amount` in paise, sent in rupees like every value.
 */
export function captureAppointmentPayment(
  appointmentId: string,
  stage: 'confirmed' | 'failed' | 'released' | 'refunded',
  money: { amount?: number | null; currency?: string | null } = {},
  log?: Log,
): void {
  void captureServerEvent(
    `appointment_payment_${stage}`,
    `appointment_${appointmentId}`,
    {
      appointment_id: appointmentId,
      value: money.amount == null ? null : money.amount / 100,
      currency: money.currency ?? null,
    },
    log,
  );
}
