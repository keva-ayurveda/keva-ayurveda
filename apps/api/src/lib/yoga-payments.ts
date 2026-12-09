/**
 * Paying for a yoga course (Keva-owned; see YOGA.md). The payment is a Razorpay one-time order
 * against a `yoga_price_options` row; confirming it (client verify, webhook or reconciliation
 * follow-up) activates or extends the customer's enrolment.
 *
 * Confirmation is idempotent: a payment that is already captured is a no-op, so replaying the
 * webhook or calling verify twice never moves `endsAt`. Nothing here logs health data (there is
 * none), and no amount ever comes from the client.
 */
import { and, eq, gte, lt, or } from 'drizzle-orm';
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
 * Reuse means two payment attempts hit one Razorpay order, which accepts a single captured payment, so a customer
 * who closed the window and approved a UPI request later cannot be charged twice for one purchase.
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
  if (!db) return 'missing';
  const outcome = await db.transaction(async (tx): Promise<Confirmed | 'noop' | 'missing' | 'mismatch'> => {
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

  if (typeof outcome === 'string') return outcome;

  // After commit; a failed email never undoes a payment.
  try {
    await sendYogaEnrolmentEmail(outcome.customerId, outcome.courseId, outcome.endsAt, opts.log);
  } catch (err) {
    opts.log?.error(err);
  }
  return 'confirmed';
}

/** payment.failed: only a payment still waiting is marked; a captured one is never downgraded. */
export async function markYogaPaymentFailed(providerOrderId: string): Promise<void> {
  if (!db) return;
  await db
    .update(schema.yogaPayments)
    .set({ status: 'failed', updatedAt: new Date() })
    .where(and(eq(schema.yogaPayments.providerOrderId, providerOrderId), eq(schema.yogaPayments.status, 'created')));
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

/** Yoga payments captured or created in [start, end), shaped for the nightly reconciliation. */
export async function yogaPaymentsForReconcile(start: Date, end: Date): Promise<DbPayment[]> {
  if (!db) return [];
  const rows = await db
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
    .where(
      and(
        eq(schema.yogaPayments.provider, 'razorpay'),
        or(
          and(gte(schema.yogaPayments.capturedAt, start), lt(schema.yogaPayments.capturedAt, end)),
          and(gte(schema.yogaPayments.createdAt, start), lt(schema.yogaPayments.createdAt, end)),
        ),
      ),
    );
  return rows.map(toDbPayment);
}
