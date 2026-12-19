/**
 * Yoga payment receipt (Keva-owned; see YOGA.md). Transactional: sent once, after a course payment commits.
 * Says the payment is received and that Aureva Yoga delivers the course and emails the login link. No dates,
 * no course link, no health wording.
 */
import { and, desc, eq } from 'drizzle-orm';
import { formatINR } from '@store/core';
import { db, schema } from '@store/db';
import { sendEmail, type SendEmailInput, type SendEmailResult } from '../email';
import { esc, eyebrow, heading, paragraph, row, shell, textFooter } from './layout';
import type { Logger } from './context';
import { brand } from '../brand';

export function renderYogaEnrolment(d: { courseTitle: string; amount: number }): {
  subject: string;
  html: string;
  text: string;
} {
  const money = formatINR(d.amount);
  const delivery = 'Your course is delivered by Aureva Yoga. Look for an email from Aureva Yoga with your login link.';
  // The brand has no support address of its own: replies reach the store (EMAIL_REPLY_TO).
  const help = 'If it has not arrived within an hour, contact us by replying to this email.';
  const body = [
    row(
      `${eyebrow('Payment received')}
     ${heading(`Thank you: ${esc(d.courseTitle)}`)}
     ${paragraph(`We have received your payment of <b>${esc(money)}</b> for <b>${esc(d.courseTitle)}</b>.`)}
     ${paragraph(esc(delivery))}
     ${paragraph(esc(help))}`,
      '28px 36px 0',
    ),
  ].join('\n');
  const html = shell({
    title: `Payment received | ${brand.name}`,
    preheader: 'Your payment is received.',
    body,
  });
  const text = [
    `Thank you: ${d.courseTitle}`,
    ``,
    `We have received your payment of ${money} for ${d.courseTitle}.`,
    ``,
    delivery,
    ``,
    help,
    ...textFooter(),
  ].join('\n');
  return { subject: `Your ${brand.name} yoga course is ready`, html, text };
}

/** Sends the receipt to the email the patient gave at enrolment. */
export async function sendYogaEnrolmentEmail(enrolmentId: string, log?: Logger): Promise<SendEmailResult> {
  if (!db) return { sent: false, reason: 'no_database' };
  const [en] = await db
    .select({ email: schema.yogaEnrolments.patientEmail, title: schema.yogaCourses.title })
    .from(schema.yogaEnrolments)
    .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, schema.yogaEnrolments.courseId))
    .where(eq(schema.yogaEnrolments.id, enrolmentId))
    .limit(1);
  if (!en) return { sent: false, reason: 'enrolment_not_found' };
  if (!en.email) return { sent: false, reason: 'no_recipient' };
  const [pay] = await db
    .select({ amount: schema.yogaPayments.amount })
    .from(schema.yogaPayments)
    .where(and(eq(schema.yogaPayments.enrolmentId, enrolmentId), eq(schema.yogaPayments.status, 'captured')))
    .orderBy(desc(schema.yogaPayments.capturedAt))
    .limit(1);
  if (!pay) return { sent: false, reason: 'no_payment' };
  const { subject, html, text } = renderYogaEnrolment({ courseTitle: en.title, amount: pay.amount });
  return deliverYogaReceipt(enrolmentId, { to: en.email, subject, html, text }, log);
}

/** Reasons that never carry the address; anything else (a provider's message can quote it) becomes `provider_error`. */
function safeReason(reason: string | undefined): string {
  if (reason === 'not_configured' || reason === 'no_recipient' || (reason && /^http_\d{3}$/.test(reason))) return reason;
  return 'provider_error';
}

/**
 * Sends the receipt and logs `{ enrolmentId, sent, reason }` only. `sendEmail` gets no logger: its log lines print the
 * recipient's address, and a patient's email never goes to logs (YOGA.md rule 10). `send` is injected by tests.
 */
export async function deliverYogaReceipt(
  enrolmentId: string,
  mail: SendEmailInput,
  log?: Logger,
  send: typeof sendEmail = sendEmail,
): Promise<SendEmailResult> {
  const result = await send(mail);
  if (result.sent) {
    log?.info?.(JSON.stringify({ enrolmentId, sent: true }));
    return result;
  }
  const reason = safeReason(result.reason);
  log?.info?.(JSON.stringify({ enrolmentId, sent: false, reason }));
  return { sent: false, reason };
}
