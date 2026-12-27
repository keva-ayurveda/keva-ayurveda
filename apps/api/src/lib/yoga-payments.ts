/**
 * Paying for a yoga course (Keva-owned; see YOGA.md). The payment is a Razorpay one-time order
 * for the course's monthly price times the months chosen (1 by default); a renewal is another such
 * payment on the same enrolment. Confirming it (client verify or the Razorpay webhook) activates the
 * customer's enrolment and sends it to Aureva Yoga, which delivers the course. An enrol call that
 * finds an earlier order paid but never confirmed confirms it the same way (`decidePriorOrder`).
 * Nothing else confirms a payment: reconciliation only reports it.
 *
 * Confirmation is idempotent: a payment that is already captured is a no-op, so replaying the
 * webhook or calling verify twice sends nothing twice. Nothing here logs health data (there is
 * none), and no amount ever comes from the client.
 */
import { and, eq, gte, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { sendYogaEnrolmentEmail } from './emails/yoga-enrolment';
import { sendEnrolmentToAureva } from './yoga-aureva';
import { extendedEndsAt } from './yoga-aureva-rules';
import { captureServerEvent } from './posthog';
import { notifyYogaPurchase } from './yoga-notify';
import type { DbPayment } from './reconcile';

/** How long an unpaid order is offered again to the same customer instead of creating a new one. */
export const ORDER_REUSE_MS = 15 * 60_000;

/**
 * Can this earlier payment row be handed out again for a new enrol call? Only an unpaid (`created`) order at the
 * course's current price, made in the last 15 minutes. Within that window a second attempt pays the same Razorpay
 * order, which accepts a single captured payment, so the two attempts cannot both be charged. Outside it (after 15
 * minutes, a changed price) a new order is made, but only after the gateway has been asked about the old one: a
 * capture there is confirmed and an authorized payment waits, so neither leads to a second charge (`decidePriorOrder`).
 */
export function reusableOrder(row: { status: string; amount: number; createdAt: Date }, price: number, now: Date): boolean {
  return (
    row.status === 'created' &&
    row.amount === price &&
    now.getTime() - row.createdAt.getTime() < ORDER_REUSE_MS &&
    row.createdAt.getTime() <= now.getTime()
  );
}

export type PriorOrderDecision = 'reuse' | 'confirm_prior' | 'payment_pending' | 'already_enrolled' | 'new_order';

/** Does the latest payment row need a look at the gateway before deciding? Only an unpaid (`created`) or `failed` row. */
export function needsGatewayCheck(prior: { status: string } | null): boolean {
  return !!prior && (prior.status === 'created' || prior.status === 'failed');
}

/**
 * What an enrol call does about the customer's latest payment row for the course, given the gateway's payments on that
 * order (`null` only when `needsGatewayCheck` is false). A captured payment that was never confirmed (tab closed before
 * verify) is confirmed, not charged again. An authorized one will be captured soon, so no second order is made. Only
 * then is an unpaid order at the current price, made in the last 15 minutes, handed out again.
 *
 * `enrolmentStatus` is the enrolment re-read after the payment row (only needed when that row is `captured`): the webhook
 * or another tab can confirm the payment between the enrol call's upsert and that read. A captured row on an `active`
 * enrolment is then `already_enrolled`, unless it can be renewed (`canRenew`: access has ended or ends within the
 * renew window); on a `pending` one (cancelled, then bought again) a new order is made.
 */
export function decidePriorOrder(
  prior: { status: string; amount: number; createdAt: Date } | null,
  price: number,
  now: Date,
  gatewayPayments: { status: string }[] | null,
  enrolmentStatus?: string | null,
  canRenew = false,
): PriorOrderDecision {
  if (prior?.status === 'captured' && enrolmentStatus === 'active' && !canRenew) return 'already_enrolled';
  if (!prior || !needsGatewayCheck(prior)) return 'new_order';
  if (gatewayPayments?.some((p) => p.status === 'captured')) return 'confirm_prior';
  if (gatewayPayments?.some((p) => p.status === 'authorized')) return 'payment_pending';
  return reusableOrder(prior, price, now) ? 'reuse' : 'new_order';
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
  enrolmentId: string;
  amount: number;
  currency: string;
};

export async function confirmYogaPayment(
  providerOrderId: string,
  opts: { providerPaymentId?: string; amount?: number; currency?: string; log?: Log },
): Promise<'confirmed' | 'noop' | 'missing' | 'mismatch'> {
  const conn = db;
  if (!conn) return 'missing';
  const outcome = await unlessMissing(() => confirmInTx(conn, providerOrderId, opts), 'missing' as const);

  if (typeof outcome === 'string') return outcome;

  // The server's copy of the sale, keyed to the enrolment. The browser's service_payment_succeeded can go missing
  // (a closed tab, a UPI approval after the window shut), so this is the count to trust for paid enrolments.
  void captureServerEvent(
    'course_payment_confirmed',
    `enrolment_${outcome.enrolmentId}`,
    { enrolment_id: outcome.enrolmentId, value: outcome.amount / 100, currency: outcome.currency },
    opts.log,
  );

  // After commit. Aureva first and not awaited, so neither verify nor a slow email delays it; the row claim inside
  // makes verify, webhook and the job safe together.
  const log = opts.log;
  void sendEnrolmentToAureva(outcome.enrolmentId, { log }).catch((err) => log?.error(err));
  // A failed email never undoes a payment.
  try {
    await sendYogaEnrolmentEmail(outcome.enrolmentId, log);
  } catch (err) {
    log?.error(err);
  }
  // The WhatsApp "payment received" message; never throws (lib/yoga-notify.ts).
  void notifyYogaPurchase(outcome.enrolmentId, { warn: (o, m) => log?.info(JSON.stringify({ ...o, msg: m })) });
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
      .set({
        status: 'active',
        // `startsAt` marks the first activation only. `endsAt` is Keva's estimate of Aureva's rule (31 days a month
        // paid, plus 3), counted from now; Aureva's own date replaces it when the send is answered. A renewal on a
        // cancelled enrolment starts a new window.
        startsAt: enrolment.status === 'active' && enrolment.startsAt ? enrolment.startsAt : now,
        endsAt: extendedEndsAt(enrolment.status === 'active' ? enrolment.endsAt : null, now, pay.months),
        endedReason: null,
        aurevaRemoval: null,
        aurevaStatus: 'pending',
        // Database clock, as the claim compares with: the send right after this commit is always due.
        aurevaNextAttemptAt: sql`now()`,
        aurevaAttempts: 0,
        aurevaError: null,
        aurevaLastAttemptAt: null,
        updatedAt: now,
      })
      .where(eq(schema.yogaEnrolments.id, enrolment.id));
    return { result: 'confirmed', enrolmentId: enrolment.id, amount: pay.amount, currency: pay.currency };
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
    const rows = await conn
      .update(schema.yogaPayments)
      .set({ status: 'failed', updatedAt: new Date() })
      .where(and(eq(schema.yogaPayments.providerOrderId, providerOrderId), eq(schema.yogaPayments.status, 'created')))
      .returning({
        enrolmentId: schema.yogaPayments.enrolmentId,
        amount: schema.yogaPayments.amount,
        currency: schema.yogaPayments.currency,
      });
    for (const r of rows) {
      void captureServerEvent('course_payment_failed', `enrolment_${r.enrolmentId}`, {
        enrolment_id: r.enrolmentId,
        value: r.amount / 100,
        currency: r.currency,
      });
    }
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
