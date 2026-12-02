/**
 * Delivered email. Its job is not to inform (the customer has the parcel) but to open the return
 * window clearly and give the reply path, so a sizing problem becomes a reply rather than a
 * chargeback or a public review.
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

export interface OrderDeliveredData {
  orderNumber: string;
  items: Line[];
  shippingAddress: Address;
  isCod: boolean;
  codAmount: number;
}

export function renderOrderDelivered(d: OrderDeliveredData): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = (d.shippingAddress.name ?? '').trim().split(/\s+/)[0] || 'there';

  const body = [
    row(
      `${eyebrow('Delivered')}
     ${heading(`Delivered, ${firstName}.`)}
     ${paragraph(
       `Order ${strong(d.orderNumber)} has been delivered.
       ${d.isCod ? `Thanks for paying ${strong(formatINR(d.codAmount))} to the courier. ` : ''}
       We hope you love it. If the fit or anything else is not right, reply to this email within
       7 days and we'll sort out a return or exchange.`,
     )}`,
      '28px 36px 0',
    ),
    row(itemsTable(d.items, formatINR)),
    row(cta('Shop new arrivals', SITE_URL), '26px 36px 0;text-align:center'),
  ].join('\n');

  const html = shell({
    title: `Order ${d.orderNumber} delivered`,
    preheader: `Order ${d.orderNumber} has been delivered. 7 days to return or exchange.`,
    body,
  });

  const text = [
    `Delivered, ${firstName}.`,
    ``,
    `Order ${d.orderNumber} has been delivered.`,
    ...(d.isCod ? [`Thanks for paying ${formatINR(d.codAmount)} to the courier.`] : []),
    `If anything is not right, reply to this email within 7 days for a return or exchange.`,
    ``,
    ...d.items.map(
      (i) => `  ${i.quantity}× ${i.productTitle}${i.variantTitle ? ` (${i.variantTitle})` : ''}`,
    ),
    ...textFooter(),
  ].join('\n');

  return { subject: `Order ${d.orderNumber} delivered`, html, text };
}

export async function sendOrderDelivered(orderId: string, log?: Logger): Promise<SendEmailResult> {
  const ctx = await loadOrderEmailContext(orderId, log);
  if ('sent' in ctx) return ctx;
  const { order, items } = ctx;

  const { subject, html, text } = renderOrderDelivered({
    orderNumber: order.orderNumber,
    items,
    shippingAddress: (order.shippingAddress ?? {}) as Address,
    isCod: order.paymentMethod === 'cod',
    codAmount: order.codAmount,
  });

  return sendEmail({ to: order.email!, subject, html, text }, log);
}
