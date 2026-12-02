/**
 * Single refund path (Backend §8.4), shared by the order-level refund action and the returns
 * flow. Prepaid goes back through Razorpay; COD has nothing to reverse at the gateway, so the
 * row is recorded as processed and settled out of band.
 */
import { eq } from 'drizzle-orm';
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

export async function issueRefund(
  input: IssueRefundInput,
  log?: { error: (err: unknown) => void },
): Promise<IssueRefundResult> {
  if (!db) throw new Error('database not configured');

  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, input.orderId)).limit(1);
  if (!order) throw new Error('order_not_found');

  const [payment] = await db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.orderId, order.id))
    .limit(1);

  const [refund] = await db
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
