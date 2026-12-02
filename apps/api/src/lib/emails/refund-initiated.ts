/**
 * Refund email. Sent per refund rather than per order, because partial refunds are normal (a
 * single returned item out of three) and a customer who gets one mail for two refunds will assume
 * the second never happened.
 */
import { formatINR } from '@store/core';
import { sendEmail, type SendEmailResult } from '../email';
import {
  BRAND,
  type Address,
  cta,
  eyebrow,
  heading,
  infoCard,
  paragraph,
  row,
  shell,
  strong,
  textFooter,
} from './layout';
import { loadOrderEmailContext, type Logger } from './context';

const REFUND_WINDOW = '5 to 7 business days';

export interface RefundInitiatedData {
  orderNumber: string;
  shippingAddress: Address;
  refundAmount: number;
  isPartial: boolean;
  orderTotal: number;
  trackUrl: string;
}

export function renderRefundInitiated(d: RefundInitiatedData): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = (d.shippingAddress.name ?? '').trim().split(/\s+/)[0] || 'there';

  const summary = [
    `Refund amount: <span style="color:${BRAND.success};font-weight:700">${formatINR(d.refundAmount)}</span>`,
    `Order: ${strong(d.orderNumber)}`,
    d.isPartial ? `Order total: ${strong(formatINR(d.orderTotal))}` : null,
    `Back to: your original payment method`,
  ]
    .filter(Boolean)
    .join('<br>');

  const body = [
    row(
      `${eyebrow('Refund on its way')}
     ${heading(`Your refund is on its way, ${firstName}.`)}
     ${paragraph(
       `We've started a ${d.isPartial ? 'partial ' : ''}refund of ${strong(formatINR(d.refundAmount))}
       for order ${strong(d.orderNumber)}. It goes back to the method you paid with and usually
       lands within ${REFUND_WINDOW}. Your bank sets the exact timing, not us.`,
     )}`,
      '28px 36px 0',
    ),
    row(infoCard('Refund summary', summary)),
    row(cta('View your order', d.trackUrl), '26px 36px 0;text-align:center'),
  ].join('\n');

  const html = shell({
    title: `Refund of ${formatINR(d.refundAmount)} started`,
    preheader: `${formatINR(d.refundAmount)} refunded for order ${d.orderNumber} · arrives within ${REFUND_WINDOW}.`,
    body,
    footerNote: 'Refunds are processed by your bank, so timing can vary.',
  });

  const text = [
    `Your refund is on its way, ${firstName}.`,
    ``,
    `We've started a ${d.isPartial ? 'partial ' : ''}refund of ${formatINR(d.refundAmount)} for order ${d.orderNumber}.`,
    `It goes back to your original payment method, usually within ${REFUND_WINDOW}.`,
    ``,
    `Refund amount: ${formatINR(d.refundAmount)}`,
    `Order: ${d.orderNumber}`,
    ...(d.isPartial ? [`Order total: ${formatINR(d.orderTotal)}`] : []),
    ``,
    `View your order: ${d.trackUrl}`,
    ...textFooter(),
  ].join('\n');

  return { subject: `Refund of ${formatINR(d.refundAmount)} for order ${d.orderNumber}`, html, text };
}

export async function sendRefundInitiated(
  orderId: string,
  refundAmount: number,
  log?: Logger,
): Promise<SendEmailResult> {
  const ctx = await loadOrderEmailContext(orderId, log);
  if ('sent' in ctx) return ctx;
  const { order, trackUrl } = ctx;

  const { subject, html, text } = renderRefundInitiated({
    orderNumber: order.orderNumber,
    shippingAddress: (order.shippingAddress ?? {}) as Address,
    refundAmount,
    isPartial: refundAmount < order.totalAmount,
    orderTotal: order.totalAmount,
    trackUrl,
  });

  return sendEmail({ to: order.email!, subject, html, text }, log);
}
