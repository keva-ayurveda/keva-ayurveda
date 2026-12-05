/**
 * Order confirmation email (Backend §11). Sent once per order: at placement for COD, and on
 * confirmed payment for prepaid — never on an unpaid prepaid order that may still be abandoned.
 */
import { formatINR, taxAddedToTotal } from '@store/core';
import { sendEmail, type SendEmailResult } from '../email';
import {
  BRAND,
  type Address,
  type Line,
  addressHtml,
  addressText,
  cta,
  esc,
  eyebrow,
  heading,
  infoCard,
  itemsTable,
  itemsText,
  paragraph,
  row,
  shell,
  strong,
  textFooter,
  totalRow,
} from './layout';
import { loadOrderEmailContext, type Logger } from './context';

export interface OrderConfirmationData {
  orderNumber: string;
  email: string;
  paymentMethod: 'prepaid' | 'cod';
  items: Line[];
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  codAmount: number;
  shippingAddress: Address;
  trackUrl: string;
}

export function renderOrderConfirmation(d: OrderConfirmationData): {
  subject: string;
  html: string;
  text: string;
} {
  const isCod = d.paymentMethod === 'cod';
  const firstName = (d.shippingAddress.name ?? '').trim().split(/\s+/)[0] || 'there';
  // The store's GST setting as this order was priced: added on top (exclusive) gets its own line
  // so the totals add up; inclusive prices only say how much GST they contain.
  const taxAdded = taxAddedToTotal(d);
  const gstNote = taxAdded ? '' : `Includes ${formatINR(d.taxAmount)} GST · `;

  const body = [
    row(
      `${eyebrow('Order confirmed')}
     ${heading(`Thank you, ${firstName}.`)}
     ${paragraph(
       `We've got order ${strong(d.orderNumber)} and we're getting it ready.
       ${
         isCod
           ? `Keep ${strong(formatINR(d.codAmount))} ready to pay the courier on delivery.`
           : `Your payment of ${strong(formatINR(d.totalAmount))} has been received.`
       }
       We'll email you a tracking link the moment it ships.`,
     )}`,
      '28px 36px 0',
    ),
    row(itemsTable(d.items, formatINR)),
    row(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
       ${totalRow('Subtotal', formatINR(d.subtotalAmount))}
       ${d.discountAmount > 0 ? totalRow('Discount', `−${formatINR(d.discountAmount)}`, { color: BRAND.success }) : ''}
       ${totalRow('Shipping', d.shippingAmount === 0 ? 'Free' : formatINR(d.shippingAmount))}
       ${taxAdded ? totalRow('GST', formatINR(d.taxAmount)) : ''}
       ${totalRow('Total', formatINR(d.totalAmount), { bold: true })}
     </table>
     <p style="font-size:12px;color:${BRAND.faint};margin:8px 0 0">${esc(gstNote)}${isCod ? 'Cash on Delivery' : 'Paid online'}</p>`,
      '16px 36px 0',
    ),
    row(infoCard('Delivering to', addressHtml(d.shippingAddress))),
    row(cta('Track your order', d.trackUrl), '26px 36px 0;text-align:center'),
  ].join('\n');

  const html = shell({
    title: `Order ${d.orderNumber} confirmed`,
    preheader: `Order ${d.orderNumber} confirmed${isCod ? ` · Pay ${formatINR(d.codAmount)} on delivery` : ''} · we'll email tracking when it ships.`,
    body,
  });

  const text = [
    `Thank you, ${firstName}.`,
    ``,
    `Order ${d.orderNumber} is confirmed.`,
    isCod
      ? `Please keep ${formatINR(d.codAmount)} ready to pay the courier on delivery.`
      : `Your payment of ${formatINR(d.totalAmount)} has been received.`,
    ``,
    ...itemsText(d.items, formatINR),
    ``,
    `Subtotal: ${formatINR(d.subtotalAmount)}`,
    ...(d.discountAmount > 0 ? [`Discount: -${formatINR(d.discountAmount)}`] : []),
    `Shipping: ${d.shippingAmount === 0 ? 'Free' : formatINR(d.shippingAmount)}`,
    ...(taxAdded
      ? [`GST: ${formatINR(d.taxAmount)}`, `Total: ${formatINR(d.totalAmount)}`]
      : [`Total: ${formatINR(d.totalAmount)} (includes ${formatINR(d.taxAmount)} GST)`]),
    ``,
    `Delivering to:`,
    ...addressText(d.shippingAddress),
    ``,
    `Track your order: ${d.trackUrl}`,
    ...textFooter(),
  ].join('\n');

  return {
    subject: `Order ${d.orderNumber} confirmed${isCod ? ` · Pay ${formatINR(d.codAmount)} on delivery` : ''}`,
    html,
    text,
  };
}

/**
 * Load an order and mail its confirmation. Safe to call fire-and-forget: it resolves with
 * `sent: false` when there's no email on the order or the provider is unconfigured.
 */
export async function sendOrderConfirmation(orderId: string, log?: Logger): Promise<SendEmailResult> {
  const ctx = await loadOrderEmailContext(orderId, log);
  if ('sent' in ctx) return ctx;
  const { order, items, trackUrl } = ctx;

  const { subject, html, text } = renderOrderConfirmation({
    orderNumber: order.orderNumber,
    email: order.email!,
    paymentMethod: order.paymentMethod,
    items,
    subtotalAmount: order.subtotalAmount,
    discountAmount: order.discountAmount,
    shippingAmount: order.shippingAmount,
    taxAmount: order.taxAmount,
    totalAmount: order.totalAmount,
    codAmount: order.codAmount,
    shippingAddress: (order.shippingAddress ?? {}) as Address,
    trackUrl,
  });

  return sendEmail({ to: order.email!, subject, html, text }, log);
}
