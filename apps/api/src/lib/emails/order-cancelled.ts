/**
 * Cancellation email. The one question a customer has here is "where is my money", so the refund
 * position is stated up front and differs by payment method: a prepaid order has money to return,
 * a COD order never took any and saying "refund" would only confuse.
 */
import { formatINR } from '@store/core';
import { sendEmail, type SendEmailResult } from '../email';
import {
  SITE_URL,
  type Address,
  type Line,
  cta,
  eyebrow,
  heading,
  itemsTable,
  paragraph,
  row,
  shell,
  strong,
  textFooter,
} from './layout';
import { loadOrderEmailContext, type Logger } from './context';

/** Quoted to the customer for money going back to their payment method. */
const REFUND_WINDOW = '5 to 7 business days';

export interface OrderCancelledData {
  orderNumber: string;
  items: Line[];
  shippingAddress: Address;
  /** True when money was actually taken and has to come back. */
  wasPaid: boolean;
  totalAmount: number;
}

export function renderOrderCancelled(d: OrderCancelledData): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = (d.shippingAddress.name ?? '').trim().split(/\s+/)[0] || 'there';

  const moneyLine = d.wasPaid
    ? `We're returning ${strong(formatINR(d.totalAmount))} to your original payment method. It should land within ${REFUND_WINDOW}.`
    : `Nothing was charged, so there's nothing to refund.`;

  const body = [
    row(
      `${eyebrow('Order cancelled')}
     ${heading(`Order ${d.orderNumber} is cancelled.`)}
     ${paragraph(
       `Hi ${firstName}, order ${strong(d.orderNumber)} has been cancelled.
       ${moneyLine}
       If this wasn't meant to happen, reply to this email and we'll put it right.`,
     )}`,
      '28px 36px 0',
    ),
    row(itemsTable(d.items, formatINR)),
    row(cta('Continue shopping', SITE_URL), '26px 36px 0;text-align:center'),
  ].join('\n');

  const html = shell({
    title: `Order ${d.orderNumber} cancelled`,
    preheader: d.wasPaid
      ? `Order ${d.orderNumber} cancelled · ${formatINR(d.totalAmount)} refunded within ${REFUND_WINDOW}.`
      : `Order ${d.orderNumber} cancelled · nothing was charged.`,
    body,
  });

  const text = [
    `Order ${d.orderNumber} is cancelled.`,
    ``,
    `Hi ${firstName}, order ${d.orderNumber} has been cancelled.`,
    d.wasPaid
      ? `We're returning ${formatINR(d.totalAmount)} to your original payment method within ${REFUND_WINDOW}.`
      : `Nothing was charged, so there's nothing to refund.`,
    `If this wasn't meant to happen, reply to this email and we'll put it right.`,
    ``,
    ...d.items.map(
      (i) => `  ${i.quantity}× ${i.productTitle}${i.variantTitle ? ` (${i.variantTitle})` : ''}`,
    ),
    ...textFooter(),
  ].join('\n');

  return { subject: `Order ${d.orderNumber} cancelled`, html, text };
}

export async function sendOrderCancelled(orderId: string, log?: Logger): Promise<SendEmailResult> {
  const ctx = await loadOrderEmailContext(orderId, log);
  if ('sent' in ctx) return ctx;
  const { order, items } = ctx;

  const { subject, html, text } = renderOrderCancelled({
    orderNumber: order.orderNumber,
    items,
    shippingAddress: (order.shippingAddress ?? {}) as Address,
    // COD that never reached delivery was never charged; 'paid' is the only state with money in.
    wasPaid: order.paymentStatus === 'paid' || order.paymentStatus === 'partially_refunded',
    totalAmount: order.totalAmount,
  });

  return sendEmail({ to: order.email!, subject, html, text }, log);
}
