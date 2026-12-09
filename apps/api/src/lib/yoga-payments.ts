/**
 * Paying for a yoga course (Keva-owned; see YOGA.md). The payment is a Razorpay one-time order
 * against a `yoga_price_options` row; confirming it (client verify or the Razorpay webhook)
 * activates or extends the customer's enrolment. Nothing else confirms a payment: reconciliation
 * only reports it, and an operator's "Grant access" is separate (YOGA.md rule 10).
 *
 * Confirmation is idempotent: a payment that is already captured is a no-op, so replaying the
 * webhook or calling verify twice never moves `endsAt`. Nothing here logs health data (there is
 * none), and no amount ever comes from the client.
 */
import { and, eq, gte, inArray, lt, or, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { accessWindow } from './yoga';

export { accessWindow };
import { sendYogaEnrolmentEmail } from './emails/yoga-enrolment';
import type { DbPayment } from './reconcile';

/** How long an unpaid order is offered again to the same customer instead of creating a new one. */
export const ORDER_REUSE_MS = 15 * 60_000;

/**
 * Can this earlier payment row be handed out again for a new enrol call? Only an unpaid (`created`) order for the
 * same price option, at the same amount and access length the option has now, made in the last 15 minutes.
 * Within that window a second attempt pays the same Razorpay order, which accepts a single captured payment, so the
 * two attempts cannot both be charged. Outside it (after 15 minutes, another option, a changed price) a new order is
 * made: a capture on the old order that has not been confirmed yet does not stop a second charge (YOGA.md rule 10).
 */
export function reusableOrder(
  row: { status: string; priceOptionId: string; amount: number; accessDays: number; createdAt: Date },
  option: { id: string; amount: number; accessDays: number },
  now: Date,
): boolean {
  return (
    row.status === 'created' &&
    row.priceOptionId === option.id &&
    row.amount === option.amount &&
    row.accessDays === option.accessDays &&
    now.getTime() - row.createdAt.getTime() < ORDER_REUSE_MS &&
    row.createdAt.getTime() <= now.getTime()
  );
}

/**
 * What to do with a payment row given the gateway's view of it. Only `captured` is final: a
 * `failed` row can still be paid (Razorpay lets a customer retry on the same order), so a later
 * capture is honoured. A gateway amount or currency that differs from our snapshot is never
 * auto-confirmed.
 */
export function decideConfirmation(
  pay: { status: string; amount: number; currency: string },
  gateway: { amount?: number; currency?: string },
): 'confirm' | 'noop' | 'mismatch' {
  if (pay.status === 'captured') return 'noop';
  if (gateway.amount != null && gateway.amount !== pay.amount) return 'mismatch';
  if (gateway.currency != null && gateway.currency.toUpperCase() !== pay.currency.toUpperCase()) return 'mismatch';
  return 'confirm';
}

type Log = { info: (m: string) => void; error: (e: unknown) => void };

/**
 * Postgres `42P01` (undefined table): migration 0012 has not been applied to this database. The engine
 * hooks that reach yoga (webhook, reconciliation) treat it as "no yoga here", so the shop keeps working.
 * Drizzle wraps the driver error, so the code may sit on `cause` (as `pgCode` in routes/admin-yoga.ts).
 */
export function isMissingTable(err: unknown): boolean {
  if (err == null || typeof err !== 'object') return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } | null };
  return (e.code ?? e.cause?.code) === '42P01';
}

/** Run a yoga query: a missing yoga table gives `fallback`; every other error is rethrown. */
async function unlessMissing<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isMissingTable(err)) return fallback;
    throw err;
  }
}

type Confirmed = {
  result: 'confirmed';
  customerId: string;
  courseId: string;
  endsAt: Date;
};

export async function confirmYogaPayment(
  providerOrderId: string,
  opts: { providerPaymentId?: string; amount?: number; currency?: string; log?: Log },
): Promise<'confirmed' | 'noop' | 'missing' | 'mismatch'> {
  const conn = db;
  if (!conn) return 'missing';
  const outcome = await unlessMissing(() => confirmInTx(conn, providerOrderId, opts), 'missing' as const);

  if (typeof outcome === 'string') return outcome;

  // After commit; a failed email never undoes a payment.
  try {
    await sendYogaEnrolmentEmail(outcome.customerId, outcome.courseId, outcome.endsAt, opts.log);
  } catch (err) {
    opts.log?.error(err);
  }
  return 'confirmed';
}

function confirmInTx(
  conn: NonNullable<typeof db>,
  providerOrderId: string,
  opts: { providerPaymentId?: string; amount?: number; currency?: string },
): Promise<Confirmed | 'noop' | 'missing' | 'mismatch'> {
  return conn.transaction(async (tx): Promise<Confirmed | 'noop' | 'missing' | 'mismatch'> => {
    const [pay] = await tx
      .select()
      .from(schema.yogaPayments)
      .where(eq(schema.yogaPayments.providerOrderId, providerOrderId))
      .for('update')
      .limit(1);
    if (!pay) return 'missing';
    const decision = decideConfirmation(pay, { amount: opts.amount, currency: opts.currency });
    if (decision !== 'confirm') return decision;

    const now = new Date();
    const [enrolment] = await tx
      .select()
      .from(schema.yogaEnrolments)
      .where(eq(schema.yogaEnrolments.id, pay.enrolmentId))
      .for('update')
      .limit(1);
    if (!enrolment) return 'missing';

    // A cancelled enrolment that is paid for again starts a fresh window rather than extending
    // the old one.
    const base = enrolment.status === 'active' ? enrolment : { startsAt: null, endsAt: null };
    const window = accessWindow(base, pay.accessDays, now);

    await tx
      .update(schema.yogaPayments)
      .set({
        status: 'captured',
        providerPaymentId: opts.providerPaymentId ?? pay.providerPaymentId,
        capturedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.yogaPayments.id, pay.id));
    await tx
      .update(schema.yogaEnrolments)
      .set({ status: 'active', startsAt: window.startsAt, endsAt: window.endsAt, endedReason: null, updatedAt: now })
      .where(eq(schema.yogaEnrolments.id, enrolment.id));
    return { result: 'confirmed', customerId: enrolment.customerId, courseId: enrolment.courseId, endsAt: window.endsAt };
  });
}

/**
 * payment.failed: only a payment still waiting is marked; a captured one is never downgraded. Quiet when the
 * yoga tables do not exist, so a failed shop payment does not log an error.
 */
export async function markYogaPaymentFailed(providerOrderId: string): Promise<void> {
  const conn = db;
  if (!conn) return;
  await unlessMissing(async () => {
    await conn
      .update(schema.yogaPayments)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(and(eq(schema.yogaPayments.providerOrderId, providerOrderId), eq(schema.yogaPayments.status, 'created')));
  }, undefined);
}

/** Map a yoga payment to the reconciliation row shape: orderId is the enrolment id. */
export function toDbPayment(r: {
  id: string;
  enrolmentId: string;
  courseSlug: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  amount: number;
  currency: string;
  status: string;
  capturedAt: Date | null;
}): DbPayment {
  return {
    id: r.id,
    orderId: r.enrolmentId,
    orderNumber: `YOGA-${r.courseSlug}`,
    providerOrderId: r.providerOrderId,
    providerPaymentId: r.providerPaymentId,
    amount: r.amount,
    currency: r.currency,
    status: r.status,
    capturedAt: r.capturedAt,
  };
}

/**
 * Which yoga payment rows a reconciliation day needs: captured or created in [start, end), plus every row a gateway
 * payment of that day points at by order id (as the shop query in jobs/reconcile-payments.ts). So an order created
 * before midnight and paid after it still maps to its `YOGA-<slug>` row. An empty id list adds no `in` clause.
 */
export function reconcileScope(start: Date, end: Date, gatewayOrderIds: readonly string[]): SQL | undefined {
  const scope: (SQL | undefined)[] = [
    and(gte(schema.yogaPayments.capturedAt, start), lt(schema.yogaPayments.capturedAt, end)),
    and(gte(schema.yogaPayments.createdAt, start), lt(schema.yogaPayments.createdAt, end)),
  ];
  const ids = [...new Set(gatewayOrderIds)];
  if (ids.length) scope.push(inArray(schema.yogaPayments.providerOrderId, ids));
  return and(eq(schema.yogaPayments.provider, 'razorpay'), or(...scope));
}

/**
 * Yoga payments for one reconciliation day (see `reconcileScope`), shaped for the report. Empty when the yoga tables
 * do not exist (migration 0012 not applied).
 */
export async function yogaPaymentsForReconcile(
  start: Date,
  end: Date,
  gatewayOrderIds: readonly string[] = [],
): Promise<DbPayment[]> {
  const conn = db;
  if (!conn) return [];
  const rows = await unlessMissing(() => selectForReconcile(conn, reconcileScope(start, end, gatewayOrderIds)), []);
  return rows.map(toDbPayment);
}

function selectForReconcile(conn: NonNullable<typeof db>, where: SQL | undefined) {
  return conn
    .select({
      id: schema.yogaPayments.id,
      enrolmentId: schema.yogaPayments.enrolmentId,
      courseSlug: schema.yogaCourses.slug,
      providerOrderId: schema.yogaPayments.providerOrderId,
      providerPaymentId: schema.yogaPayments.providerPaymentId,
      amount: schema.yogaPayments.amount,
      currency: schema.yogaPayments.currency,
      status: schema.yogaPayments.status,
      capturedAt: schema.yogaPayments.capturedAt,
    })
    .from(schema.yogaPayments)
    .innerJoin(schema.yogaEnrolments, eq(schema.yogaEnrolments.id, schema.yogaPayments.enrolmentId))
    .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, schema.yogaEnrolments.courseId))
    .where(where);
}
