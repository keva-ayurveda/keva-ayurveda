/**
 * Shipped email. Sent when a shipment is booked, manually or through Delhivery. This is the mail
 * customers actually wait for, so the tracking number is given as text as well as a button:
 * remote-image and link blocking is common, and a bare button leaves them with nothing.
 */
import { formatINR } from '@store/core';
import { sendEmail, type SendEmailResult } from '../email';
import {
  type Address,
  type Line,
  addressHtml,
  addressText,
  cta,
  eyebrow,
  heading,
  infoCard,
  itemsTable,
  paragraph,
  row,
  shell,
  strong,
  textFooter,
} from './layout';
import { latestFulfillment, loadOrderEmailContext, type Logger } from './context';

export interface OrderShippedData {
  orderNumber: string;
  items: Line[];
  shippingAddress: Address;
  carrier: string | null;
  trackingNumber: string | null;
  trackUrl: string;
}

export function renderOrderShipped(d: OrderShippedData): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = (d.shippingAddress.name ?? '').trim().split(/\s+/)[0] || 'there';
  const carrier = d.carrier ?? 'our courier partner';

  const trackingRows = [
    d.carrier ? `Carrier: ${strong(d.carrier)}` : null,
    d.trackingNumber ? `Tracking number: ${strong(d.trackingNumber)}` : null,
  ].filter(Boolean) as string[];

  const body = [
    row(
      `${eyebrow('On its way')}
     ${heading(`It's on the way, ${firstName}.`)}
     ${paragraph(
       `Order ${strong(d.orderNumber)} has left our warehouse with ${strong(carrier)}.
       Most orders reach their destination in 3 to 5 business days.`,
     )}`,
      '28px 36px 0',
    ),
    trackingRows.length ? row(infoCard('Shipment', trackingRows.join('<br>'))) : '',
    row(itemsTable(d.items, formatINR)),
    row(infoCard('Delivering to', addressHtml(d.shippingAddress))),
    row(cta('Track your order', d.trackUrl), '26px 36px 0;text-align:center'),
  ]
    .filter(Boolean)
    .join('\n');

  const html = shell({
    title: `Order ${d.orderNumber} has shipped`,
    preheader: `Order ${d.orderNumber} has shipped${d.trackingNumber ? ` · Tracking ${d.trackingNumber}` : ''}.`,
    body,
  });

  const text = [
    `It's on the way, ${firstName}.`,
    ``,
    `Order ${d.orderNumber} has left our warehouse with ${carrier}.`,
    `Most orders arrive within 3 to 5 business days.`,
    ``,
    ...(d.carrier ? [`Carrier: ${d.carrier}`] : []),
    ...(d.trackingNumber ? [`Tracking number: ${d.trackingNumber}`] : []),
    ``,
    ...d.items.map(
      (i) => `  ${i.quantity}× ${i.productTitle}${i.variantTitle ? ` (${i.variantTitle})` : ''}`,
    ),
    ``,
    `Delivering to:`,
    ...addressText(d.shippingAddress),
    ``,
    `Track your order: ${d.trackUrl}`,
    ...textFooter(),
  ].join('\n');

  return { subject: `Order ${d.orderNumber} has shipped`, html, text };
}

export async function sendOrderShipped(orderId: string, log?: Logger): Promise<SendEmailResult> {
  const ctx = await loadOrderEmailContext(orderId, log);
  if ('sent' in ctx) return ctx;
  const { order, items, trackUrl } = ctx;

  const fulfillment = await latestFulfillment(order.id);
  const { subject, html, text } = renderOrderShipped({
    orderNumber: order.orderNumber,
    items,
    shippingAddress: (order.shippingAddress ?? {}) as Address,
    carrier: fulfillment?.carrier ?? null,
    trackingNumber: fulfillment?.trackingNumber ?? null,
    // The carrier's own tracking page beats ours when we have it: it is live to the minute.
    trackUrl: fulfillment?.trackingUrl ?? trackUrl,
  });

  return sendEmail({ to: order.email!, subject, html, text }, log);
}
