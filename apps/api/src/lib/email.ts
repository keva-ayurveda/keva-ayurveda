/**
 * Transactional email over Resend's REST API — no SDK dependency, same shape as the Razorpay and
 * Delhivery adapters. Degrades gracefully: with no RESEND_API_KEY `emailConfigured` is false and
 * every send is a logged no-op, so local dev and staging never try to mail real customers.
 *
 * Sending must never break an order. Callers use `sendEmail` fire-and-forget; failures are logged
 * and swallowed, because a bounced confirmation is not a reason to fail a paid checkout.
 */
import { brand, siteHost } from './brand';

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM ?? `${brand.name} <orders@${siteHost}>`;
const replyTo = process.env.EMAIL_REPLY_TO || undefined;

export const emailConfigured = !!apiKey;
export const emailFrom = from;

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  /** Plain-text alternative — improves deliverability and covers text-only clients. */
  text?: string;
  /**
   * Extra RFC-5322 headers. Bulk mail needs List-Unsubscribe and List-Unsubscribe-Post:
   * Gmail and Yahoo require one-click unsubscribe from anyone sending marketing at volume,
   * and without them a welcome mail is far likelier to land in spam.
   */
  headers?: Record<string, string>;
}

export interface SendEmailResult {
  sent: boolean;
  id?: string;
  /** Why it didn't send: 'not_configured', 'no_recipient', or the provider error. */
  reason?: string;
}

/**
 * Minimal logging surface. `info` is optional because several order-path callers (refunds, the
 * tracking poller) only carry an error sink, and mail must not force them to grow one.
 */
export interface Logger {
  info?: (msg: string) => void;
  error: (err: unknown) => void;
}

/**
 * Send one transactional email. Resolves with `sent: false` rather than throwing — callers are
 * side-effects on an already-committed order and must not care whether the mail landed.
 */
export async function sendEmail(input: SendEmailInput, log?: Logger): Promise<SendEmailResult> {
  if (!emailConfigured) {
    log?.info?.(`email skipped (RESEND_API_KEY unset): "${input.subject}" → ${input.to}`);
    return { sent: false, reason: 'not_configured' };
  }
  if (!input.to) return { sent: false, reason: 'no_recipient' };

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      log?.error(new Error(`resend_send_failed: ${res.status} ${body.message ?? ''}`));
      return { sent: false, reason: body.message ?? `http_${res.status}` };
    }
    log?.info?.(`email sent: "${input.subject}" → ${input.to} (${body.id})`);
    return { sent: true, id: body.id };
  } catch (err) {
    log?.error(err);
    return { sent: false, reason: String(err) };
  }
}
