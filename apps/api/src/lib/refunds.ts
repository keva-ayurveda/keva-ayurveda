/**
 * Single refund path (Backend §8.4), shared by the order-level refund action and the returns
 * flow. Prepaid goes back through Razorpay; COD has nothing to reverse at the gateway, so the
 * row is recorded as processed and settled out of band.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { razorpay, razorpayConfigured } from './razorpay';
import { notifyOrderEventDetached } from './notifications';
import { mailDetached } from './emails/context';
import { sendRefundInitiated } from './emails/refund-initiated';

export interface IssueRefundInput {
  orderId: string;
  /** Paise. */
  amount: number;
  reason?: string | null;
  staffId: string;
  /** Extra context for the order timeline, e.g. "Return CE-1012-R1". */
  note?: string | null;
}

export interface IssueRefundResult {
  refundId: string;
  status: 'processed' | 'pending';
  /** True when the gateway call failed and a webhook/retry must reconcile. */
  needsReconciliation: boolean;
}

/**
 * A refund the order can't take. `statusCode` is read by the API's error handler, so a caller
 * that lets this propagate answers 4xx with the code as `error` rather than a 500.
 */
export class RefundError extends Error {
  readonly statusCode: number;
  constructor(
    readonly code: 'order_not_found' | 'invalid_amount' | 'not_refundable' | 'amount_exceeds_refundable',
    statusCode = 409,
  ) {
    super(code);
    this.statusCode = statusCode;
  }
}

type OrderRow = typeof schema.orders.$inferSelect;
type PaymentRow = typeof schema.payments.$inferSelect;

/**
 * How much money we actually hold for this order, i.e. the most that can ever be refunded.
 * Prepaid: the total, once paid. COD: the full total once the courier has collected (tracking
 * flips it to 'paid'); before that, only an online advance that was captured, if there was one.
 * Anything not yet paid (pending / failed / voided) or already fully refunded holds nothing.
 */
function capturedAmountOf(order: OrderRow, payment: PaymentRow | undefined): number {
  const advance = payment?.status === 'captured' ? payment.amount : 0;
  switch (order.paymentStatus) {
    case 'paid':
      return order.totalAmount;
    case 'cod_pending':
      return order.paymentMethod === 'cod' ? advance : 0;
    case 'partially_refunded':
      if (order.paymentMethod === 'prepaid') return order.totalAmount;
      return order.deliveryStatus === 'delivered' ? order.totalAmount : advance;
    default:
      return 0;
  }
}

export async function issueRefund(
  input: IssueRefundInput,
  log?: { error: (err: unknown) => void },
): Promise<IssueRefundResult> {
  if (!db) throw new Error('database not configured');
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new RefundError('invalid_amount', 400);

  /**
   * Validate and record the refund under a row lock on the order, so two staff clicking refund
   * at once (or a double-submitted form) can't each pass the balance check and together refund
   * more than was paid. The new row is inserted 'pending' inside the lock, and pending rows count
   * against the balance, so the second request sees the first one's claim. The gateway call
   * happens after commit — holding the lock across a network round trip isn't worth it.
   */
  const { order, payment, refund } = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, input.orderId))
      .for('update')
      .limit(1);
    if (!order) throw new RefundError('order_not_found', 404);

    const [payment] = await tx
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.orderId, order.id))
      .limit(1);

    const captured = capturedAmountOf(order, payment);
    if (captured <= 0) throw new RefundError('not_refundable');

    const [claimed] = await tx
      .select({ total: sql<number>`coalesce(sum(${schema.refunds.amount}), 0)::int` })
      .from(schema.refunds)
      .where(
        and(eq(schema.refunds.orderId, order.id), inArray(schema.refunds.status, ['pending', 'processed'])),
      );
    if (input.amount > captured - Number(claimed?.total ?? 0)) {
      throw new RefundError('amount_exceeds_refundable');
    }

    const [refund] = await tx
      .insert(schema.refunds)
      .values({
        orderId: order.id,
        paymentId: payment?.id ?? null,
        amount: input.amount,
        reason: input.reason ?? null,
        status: 'pending',
        createdBy: input.staffId,
      })
      .returning();
    return { order, payment, refund };
  });

  let status: 'processed' | 'pending' = 'processed';
  let needsReconciliation = false;

  if (order.paymentMethod === 'prepaid' && payment?.providerPaymentId && razorpayConfigured) {
    try {
      const r = await razorpay.refund(payment.providerPaymentId, input.amount);
      await db
        .update(schema.refunds)
        .set({ status: 'processed', providerRefundId: r.providerRefundId })
        .where(eq(schema.refunds.id, refund!.id));
    } catch (err) {
      log?.error(err);
      // Leave the row 'pending' — a webhook or manual retry reconciles it.
      status = 'pending';
      needsReconciliation = true;
    }
  } else {
    await db.update(schema.refunds).set({ status: 'processed' }).where(eq(schema.refunds.id, refund!.id));
  }

  // Sum every processed refund so partial refunds accumulate correctly instead of each one
  // independently deciding whether the order is "fully" refunded.
  const priorRows = await db
    .select({ amount: schema.refunds.amount, status: schema.refunds.status })
    .from(schema.refunds)
    .where(eq(schema.refunds.orderId, order.id));
  const refunded = priorRows
    .filter((r) => r.status === 'processed')
    .reduce((sum, r) => sum + r.amount, 0);

  await db
    .update(schema.orders)
    .set({
      paymentStatus: refunded >= order.totalAmount ? 'refunded' : 'partially_refunded',
      updatedAt: new Date(),
    })
    .where(eq(schema.orders.id, order.id));

  await db.insert(schema.orderEvents).values({
    orderId: order.id,
    type: 'refund',
    message: `Refund ₹${Math.round(input.amount / 100)}${input.reason ? ` · ${input.reason}` : ''}${
      input.note ? ` (${input.note})` : ''
    }${needsReconciliation ? ' · gateway pending' : ''}`,
    actor: input.staffId,
  });

  // Tell the customer the money is on its way. Hooked here rather than at the two call sites so
  // an admin refund and a return-driven refund both notify identically.
  notifyOrderEventDetached(order.id, 'refund_initiated', log, {
    refundAmount: input.amount,
    dedupeSuffix: refund!.id,
  });
  mailDetached(() => sendRefundInitiated(order.id, input.amount, log), log);

  return { refundId: refund!.id, status, needsReconciliation };
}
