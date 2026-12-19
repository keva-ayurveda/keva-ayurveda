/**
 * Consultation booking and payment receipts (client module, see CONSULTATION.md). Transactional, sent once each.
 * Carries the place, the date and (for payment) the amount. Never the concern, the note or the visit type.
 */
import { esc, eyebrow, heading, paragraph, row, shell, textFooter } from './layout';
import { brand } from '../brand';
import { bookingReceivedText, paymentReceivedText, type SendKind } from '../consultation';

export function consultationEmail(
  kind: SendKind,
  v: { name: string; location: string; date: string; amount?: string },
): { subject: string; html: string; text: string } {
  const paid = kind === 'payment_received';
  const subject = paid ? 'We received your payment' : 'We received your booking';
  const greeting = `Hello ${v.name},`;
  const message = paid
    ? paymentReceivedText({ amount: v.amount ?? '', location: v.location, date: v.date })
    : bookingReceivedText({ location: v.location, date: v.date });
  const body = row(
    `${eyebrow(paid ? 'Payment received' : 'Booking received')}
     ${heading(esc(subject))}
     ${paragraph(esc(greeting))}
     ${paragraph(esc(message))}`,
    '28px 36px 0',
  );
  const html = shell({ title: `${subject} | ${brand.name}`, preheader: message, body });
  const text = [greeting, '', message, ...textFooter()].join('\n');
  return { subject, html, text };
}
