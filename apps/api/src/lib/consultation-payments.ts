/**
 * Paying the consultation fee (client module, see CONSULTATION.md). A booking is an `appointments` row; its
 * Razorpay orders are `consultation_payments` rows. Confirming one (verify, the Razorpay webhook, or a retried
 * `pay` that finds the earlier order paid) marks the row `captured` and the booking `paid`, then sends the
 * "payment received" message once.
 *
 * Confirmation is idempotent: a row already captured is a no-op, so a webhook replay or a second verify changes
 * nothing. Lock order everywhere: payment row first, then appointment row. No amount ever comes from a request:
 * orders are made for the fee in the settings row, and confirmed at the row's own amount. Nothing here logs health
 * data, a phone number or message text.
 */
import { and, desc, eq, gte, inArray, lt, ne, or, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { DbPayment } from './reconcile';
import type { BotLog } from './whatsapp-bot/outbox';
import {
  CONSULTATION_SETTINGS_KEY,
  parseConsultationFees,
  stateOf,
  tokenMatches,
  withState,
  type ConsultationFees,
  type ConsultationInput,
  type PaymentState,
} from './consultation';
import { notifyConsultation } from './consultation-notify';
import { captureAppointmentPayment } from './posthog';

export type Log = BotLog;

/** How long an unpaid order is offered again for the same booking instead of creating a new one. */
export const ORDER_REUSE_MS = 15 * 60_000;

const silentLog: Log = { info: () => {}, warn: () => {}, error: () => {} };

// ---- Pure decisions ----

/**
 * What a `pay` call does about the booking's latest payment row, given the payments Razorpay has on that row's order
 * (`null` when there is no prior row or it was not asked; a lookup that fails never gets here, the route answers 502).
 *
 * - A payment captured on the earlier order (tab closed before verify) is confirmed, never charged again.
 * - Any other payment on it that has not failed (`created`: a UPI payment still in flight; `authorized`: about to be
 *   captured; or any status we do not know) hands out the same order again. Razorpay accepts a single captured payment
 *   per order, so a second attempt cannot become a second charge.
 * - An unpaid (`created`) order at the current fee, made in the last 15 minutes, is handed out again.
 * - Anything else (older, another fee, only failed payments, none) gets a new order at the current fee.
 */
export function decidePay(
  prior: { status: string; amount: number; createdAt: Date } | null,
  gateway: readonly { status: string }[] | null,
  fee: number,
  now: Date,
): 'new_order' | 'reuse' | 'confirm_prior' {
  if (gateway?.some((p) => p.status === 'captured')) return 'confirm_prior';
  if (!prior) return 'new_order';
  if (gateway?.some((p) => p.status !== 'failed')) return 'reuse';
  const age = now.getTime() - prior.createdAt.getTime();
  if (prior.status === 'created' && prior.amount === fee && age >= 0 && age < ORDER_REUSE_MS) return 'reuse';
  return 'new_order';
}

/**
 * What confirming does to a payment row given the gateway's payment. A captured row is final (no-op), as is a
 * refunded one (a replayed capture event must not undo a refund). A `failed` row can still be paid: Razorpay lets a
 * customer retry on the same order. An amount or currency that differs from the row is never auto-confirmed.
 */
export function decideConfirm(
  row: { status: string; amount: number; currency: string },
  paid: { amount?: number; currency?: string },
): 'confirm' | 'noop' | 'mismatch' {
  if (row.status === 'captured' || row.status === 'refunded') return 'noop';
  if (paid.amount != null && paid.amount !== row.amount) return 'mismatch';
  if (paid.currency != null && paid.currency.toUpperCase() !== row.currency.toUpperCase()) return 'mismatch';
  return 'confirm';
}

/**
 * What a `refund.processed` event does to a captured row. `full` (the refund covers the row's amount, or the amount is
 * unknown, which keeps the old behaviour): the row becomes `refunded` and the booking `refunded`. `partial`: the row
 * stays `captured`, the booking stays paid, and the refund is logged for a human.
 */
export function decideRefund(rowAmount: number, refundAmount: unknown): 'full' | 'partial' {
  if (typeof refundAmount !== 'number' || !Number.isInteger(refundAmount) || refundAmount <= 0) return 'full';
  return refundAmount >= rowAmount ? 'full' : 'partial';
}

/** Does the token a guest presents open this payment row? A missing row answers like a wrong token. */
export function tokenOpens(row: { tokenHash: string } | null | undefined, token: string): boolean {
  return !!row && token.length > 0 && tokenMatches(token, row.tokenHash);
}

/**
 * Postgres `42P01` (undefined table): migration 0014 has not been applied. The engine hooks (webhook,
 * reconciliation) treat it as "no consultation payments here", so the shop keeps working. Drizzle wraps the driver
 * error, so the code may sit on `cause`.
 */
export function isMissingTable(err: unknown): boolean {
  if (err == null || typeof err !== 'object') return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } | null };
  return (e.code ?? e.cause?.code) === '42P01';
}

/** Run a query: a missing table gives `fallback`; every other error is rethrown. */
async function unlessMissing<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isMissingTable(err)) return fallback;
    throw err;
  }
}

// ---- Reconciliation ----

const cp = schema.consultationPayments;

/**
 * Which rows a reconciliation day needs: captured or created in [start, end), plus every row a gateway payment of that
 * day points at by order id. A refund on a later day does not bring a row into that day as a capture. An empty id list
 * adds no `in` clause.
 */
export function reconcileScope(start: Date, end: Date, gatewayOrderIds: readonly string[]): SQL | undefined {
  const scope: (SQL | undefined)[] = [
    and(gte(cp.createdAt, start), lt(cp.createdAt, end)),
    and(gte(cp.capturedAt, start), lt(cp.capturedAt, end)),
  ];
  const ids = [...new Set(gatewayOrderIds)];
  if (ids.length) scope.push(inArray(cp.providerOrderId, ids));
  return or(...scope);
}

/** A row in the reconciliation shape: `orderId` is the appointment id, labelled `CONSULT-<first 8 of it>`. */
export function toDbPayment(r: {
  id: string;
  appointmentId: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  amount: number;
  currency: string;
  status: string;
  capturedAt: Date | null;
}): DbPayment {
  return {
    id: r.id,
    orderId: r.appointmentId,
    orderNumber: `CONSULT-${r.appointmentId.slice(0, 8)}`,
    providerOrderId: r.providerOrderId,
    providerPaymentId: r.providerPaymentId,
    amount: r.amount,
    currency: r.currency,
    status: r.status,
    capturedAt: r.capturedAt,
  };
}

/** Consultation payments for one reconciliation day (see `reconcileScope`). Empty when the table does not exist. */
export async function consultationPaymentsForReconcile(
  start: Date,
  end: Date,
  gatewayOrderIds: readonly string[],
): Promise<DbPayment[]> {
  const conn = db;
  if (!conn) return [];
  const rows = await unlessMissing(
    () =>
      conn
        .select({
          id: cp.id,
          appointmentId: cp.appointmentId,
          providerOrderId: cp.providerOrderId,
          providerPaymentId: cp.providerPaymentId,
          amount: cp.amount,
          currency: cp.currency,
          status: cp.status,
          capturedAt: cp.capturedAt,
        })
        .from(cp)
        .where(reconcileScope(start, end, gatewayOrderIds)),
    [],
  );
  return rows.map(toDbPayment);
}

// ---- Settings ----

/** The fees from the `consultation` settings row, or null when the row is missing or unusable. */
export async function loadConsultationFees(): Promise<ConsultationFees | null> {
  if (!db) return null;
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, CONSULTATION_SETTINGS_KEY))
    .limit(1);
  return parseConsultationFees(row?.value);
}

// ---- Bookings and orders ----

export interface PaymentRow {
  id: string;
  appointmentId: string;
  providerOrderId: string;
  amount: number;
  currency: string;
  status: string;
  tokenHash: string;
  createdAt: Date;
}

/** The booking's newest payment row, or null (also when the table does not exist: the route then answers 404). */
export async function latestPayment(appointmentId: string): Promise<PaymentRow | null> {
  const conn = db;
  if (!conn) return null;
  const [row] = await unlessMissing(
    () =>
      conn
        .select({
          id: cp.id,
          appointmentId: cp.appointmentId,
          providerOrderId: cp.providerOrderId,
          amount: cp.amount,
          currency: cp.currency,
          status: cp.status,
          tokenHash: cp.tokenHash,
          createdAt: cp.createdAt,
        })
        .from(cp)
        .where(eq(cp.appointmentId, appointmentId))
        .orderBy(desc(cp.createdAt))
        .limit(1),
    [],
  );
  return row ?? null;
}

/** The booking's payment state (`answers._consultation.payment`), or null when it has none. */
export async function bookingPaymentState(appointmentId: string): Promise<PaymentState | null> {
  if (!db) return null;
  const [row] = await db
    .select({ answers: schema.appointments.answers })
    .from(schema.appointments)
    .where(eq(schema.appointments.id, appointmentId))
    .limit(1);
  return stateOf(row?.answers)?.payment ?? null;
}

/** The appointment row for a website booking, with the module's state set to `payment`. */
export function bookingValues(d: ConsultationInput, payment: 'pending' | 'unpaid') {
  return {
    kind: 'appointment',
    source: 'website',
    status: 'new',
    name: d.name,
    phone: d.phone,
    email: d.email ?? null,
    topic: d.concern,
    location: d.location,
    preferredDate: d.preferredDate,
    heardFrom: d.heardFrom ?? null,
    // the consent given with the form (consent, Keva-owned, see CONSENT.md)
    consentCode: d.consentCode ?? null,
    answers: {
      visitType: d.visitType,
      ...(d.note ? { note: d.note } : {}),
      _consultation: {
        payment,
        sent: [],
        ...(d.whatsappUpdates === false ? { whatsapp: false } : {}),
        ...(d.userId ? { userId: d.userId } : {}),
      },
    },
  } satisfies typeof schema.appointments.$inferInsert;
}

/** First `pay`: the booking (state `pending`) and its first order, in one transaction, after the order exists. */
export async function insertBookingWithOrder(
  appointmentId: string,
  d: ConsultationInput,
  order: { providerOrderId: string; amount: number; currency: string; tokenHash: string },
): Promise<void> {
  if (!db) throw new Error('database not configured');
  await db.transaction(async (tx) => {
    await tx.insert(schema.appointments).values({ id: appointmentId, ...bookingValues(d, 'pending') });
    await tx.insert(cp).values({ appointmentId, ...order });
  });
}

/** A retried `pay`: one more order for an existing booking, with the same token hash. */
export async function insertOrder(
  appointmentId: string,
  order: { providerOrderId: string; amount: number; currency: string; tokenHash: string },
): Promise<void> {
  if (!db) throw new Error('database not configured');
  await db.insert(cp).values({ appointmentId, ...order });
}

/**
 * "Book without paying": under the appointment row lock, a `pending` booking becomes `unpaid`, then the "booking
 * received" message is sent once. Any other state (already paid, already released) is left alone.
 */
export async function releaseBooking(appointmentId: string, log: Log): Promise<'released' | 'noop'> {
  if (!db) return 'noop';
  const a = schema.appointments;
  const released = await db.transaction(async (tx) => {
    const [row] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, appointmentId)).for('update');
    const state = stateOf(row?.answers);
    if (!row || state?.payment !== 'pending') return false;
    await tx
      .update(a)
      .set({ answers: withState(row.answers, { ...state, payment: 'unpaid' }), updatedAt: new Date() })
      .where(eq(a.id, appointmentId));
    return true;
  });
  if (!released) return 'noop';
  captureAppointmentPayment(appointmentId, 'released', {}, log);
  void notifyConsultation(appointmentId, 'booking_received', log);
  return 'released';
}

// ---- Confirm, fail, refund ----

type ConfirmResult = 'confirmed' | 'noop' | 'missing' | 'mismatch';

/**
 * Confirm the payment for one Razorpay order. Locks the payment row, then the appointment row; sets the row
 * `captured` and the booking `paid` with the row's own amount; after commit sends the "payment received" message
 * (not awaited, never throws). `'missing'` for an order that is not a consultation order, or when the table does not
 * exist. A mismatch, or a second capture for a booking that already has one, is logged with the payment row id and
 * the amounts only, and left for a human.
 */
export async function confirmConsultationPayment(
  providerOrderId: string,
  opts: { providerPaymentId?: string; amount?: number; currency?: string; log?: Log },
): Promise<ConfirmResult> {
  const conn = db;
  if (!conn) return 'missing';
  const log = opts.log ?? silentLog;
  const outcome = await unlessMissing(() => confirmInTx(conn, providerOrderId, opts, log), 'missing' as const);
  if (typeof outcome === 'string') return outcome;
  captureAppointmentPayment(outcome.appointmentId, 'confirmed', outcome, log);
  void notifyConsultation(outcome.appointmentId, 'payment_received', log);
  return 'confirmed';
}

function confirmInTx(
  conn: NonNullable<typeof db>,
  providerOrderId: string,
  opts: { providerPaymentId?: string; amount?: number; currency?: string },
  log: Log,
): Promise<{ appointmentId: string; amount: number; currency: string } | Exclude<ConfirmResult, 'confirmed'>> {
  return conn.transaction(async (tx) => {
    const [pay] = await tx.select().from(cp).where(eq(cp.providerOrderId, providerOrderId)).for('update').limit(1);
    if (!pay) return 'missing' as const;
    const decision = decideConfirm(pay, { amount: opts.amount, currency: opts.currency });
    if (decision === 'mismatch') {
      log.error(
        { consultationPayment: pay.id, expected: pay.amount, received: opts.amount ?? null },
        'consultation: payment does not match its order',
      );
    }
    if (decision !== 'confirm') return decision;

    const a = schema.appointments;
    const [appt] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, pay.appointmentId)).for('update');
    if (!appt) return 'missing' as const;

    // Another order of this booking already captured (two tabs, both paid): one captured row per booking, so this
    // second payment is left for a human to refund rather than failing the webhook forever on the unique index.
    const [other] = await tx
      .select({ id: cp.id })
      .from(cp)
      .where(and(eq(cp.appointmentId, pay.appointmentId), eq(cp.status, 'captured'), ne(cp.id, pay.id)))
      .limit(1);
    if (other) {
      log.error(
        { consultationPayment: pay.id, expected: pay.amount, received: opts.amount ?? null },
        'consultation: second payment for a booking already paid',
      );
      return 'mismatch' as const;
    }

    const now = new Date();
    await tx
      .update(cp)
      .set({
        status: 'captured',
        providerPaymentId: opts.providerPaymentId ?? pay.providerPaymentId,
        capturedAt: now,
        updatedAt: now,
      })
      .where(eq(cp.id, pay.id));
    const state = stateOf(appt.answers) ?? { payment: 'paid' as const, sent: [] };
    await tx
      .update(a)
      .set({ answers: withState(appt.answers, { ...state, payment: 'paid', amount: pay.amount }), updatedAt: now })
      .where(eq(a.id, pay.appointmentId));
    return { appointmentId: pay.appointmentId, amount: pay.amount, currency: pay.currency };
  });
}

/** payment.failed: only a row still waiting is marked; a captured one is never downgraded. Quiet on a missing table. */
export async function markConsultationPaymentFailed(providerOrderId: string): Promise<void> {
  const conn = db;
  if (!conn) return;
  await unlessMissing(async () => {
    const rows = await conn
      .update(cp)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(and(eq(cp.providerOrderId, providerOrderId), eq(cp.status, 'created')))
      .returning({ appointmentId: cp.appointmentId, amount: cp.amount, currency: cp.currency });
    for (const r of rows) captureAppointmentPayment(r.appointmentId, 'failed', r);
  }, undefined);
}

/**
 * refund.processed for one of our payments (see `decideRefund`). A full refund (or one of unknown amount) locks the
 * payment row, then the appointment row, marks the row `refunded` and the booking `refunded`, keeping `amount` and
 * `sent`. A partial refund changes nothing and is logged with the payment row id and the two amounts. Quiet on a
 * missing table or a payment that is not ours; a row already refunded is left alone.
 */
export async function markConsultationRefunded(
  providerPaymentId: string,
  refundAmount: unknown,
  log: Log = silentLog,
): Promise<void> {
  const conn = db;
  if (!conn || !providerPaymentId) return;
  await unlessMissing(
    () =>
      conn.transaction(async (tx) => {
        const [pay] = await tx
          .select({ id: cp.id, appointmentId: cp.appointmentId, amount: cp.amount })
          .from(cp)
          .where(and(eq(cp.providerPaymentId, providerPaymentId), eq(cp.status, 'captured')))
          .for('update')
          .limit(1);
        if (!pay) return;
        if (decideRefund(pay.amount, refundAmount) === 'partial') {
          log.info(
            { consultationPayment: pay.id, amount: pay.amount, refunded: refundAmount },
            'consultation: partial refund, booking stays paid',
          );
          return;
        }
        const a = schema.appointments;
        const [appt] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, pay.appointmentId)).for('update');
        const now = new Date();
        await tx.update(cp).set({ status: 'refunded', updatedAt: now }).where(eq(cp.id, pay.id));
        if (!appt) return;
        const state = stateOf(appt.answers) ?? { payment: 'refunded' as const, amount: pay.amount, sent: [] };
        await tx
          .update(a)
          .set({ answers: withState(appt.answers, { ...state, payment: 'refunded' }), updatedAt: now })
          .where(eq(a.id, pay.appointmentId));
        captureAppointmentPayment(pay.appointmentId, 'refunded', { amount: pay.amount }, log);
      }),
    undefined,
  );
}
