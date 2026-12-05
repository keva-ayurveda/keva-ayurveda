/**
 * Newsletter welcome email.
 *
 * The only marketing mail in this folder — everything else here is transactional, sent about an
 * order the customer placed. That difference is why this one carries an unsubscribe link and the
 * List-Unsubscribe headers: consent here is a checkbox on a form, and it has to be as easy to
 * withdraw as it was to give.
 *
 * Its job is to confirm the address works and set the expectation (drops, restocks, offers — not
 * daily mail), so the first real campaign isn't the first time this sender appears in the inbox.
 */
import { sendEmail, type SendEmailResult } from '../email';
import { unsubscribeConfigured, unsubscribeUrl } from '../newsletter';
import {
  BRAND,
  SITE_URL,
  cta,
  esc,
  eyebrow,
  heading,
  paragraph,
  row,
  shell,
  textFooter,
} from './layout';
import type { Logger } from './context';
import { brand } from '../brand';

export function renderNewsletterWelcome(d: { unsubscribeUrl: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const body = [
    row(
      `${eyebrow('Welcome')}
     ${heading("You're on the list.")}
     ${paragraph(
       `Thanks for joining. You'll hear from us when a new drop lands, when something
        you've been waiting on comes back in stock, and when there's an offer worth
        knowing about — and not much in between.`,
     )}`,
      '28px 36px 0',
    ),
    row(cta('Shop the collection', SITE_URL), '26px 36px 0;text-align:center'),
    row(
      `<p style="font-size:12.5px;line-height:1.6;color:${BRAND.faint};margin:0;text-align:center">
         Changed your mind?
         <a href="${esc(d.unsubscribeUrl)}" style="color:${BRAND.faint};text-decoration:underline">Unsubscribe</a>
         — one click, no questions.
       </p>`,
      '22px 36px 0',
    ),
  ].join('\n');

  const html = shell({
    title: `Welcome to ${brand.name}`,
    preheader: "You're on the list — new drops, restocks and offers, first.",
    body,
  });

  const text = [
    "You're on the list.",
    ``,
    `Thanks for joining. You'll hear from us when a new drop lands, when something you've`,
    `been waiting on comes back in stock, and when there's an offer worth knowing about.`,
    ``,
    `Shop the collection: ${SITE_URL}`,
    ``,
    `Unsubscribe: ${d.unsubscribeUrl}`,
    ...textFooter(),
  ].join('\n');

  return { subject: `You're on the list — welcome to ${brand.name}`, html, text };
}

/**
 * Send the welcome. Refuses rather than degrades when links can't be signed: marketing mail with
 * no working unsubscribe path is a deliverability and consent problem, so no mail beats bad mail.
 */
export async function sendNewsletterWelcome(
  email: string,
  log?: Logger,
): Promise<SendEmailResult> {
  const url = unsubscribeUrl(email);
  if (!url || !unsubscribeConfigured()) {
    log?.error(
      new Error(
        'newsletter welcome skipped: cannot sign an unsubscribe link — set NEWSLETTER_UNSUBSCRIBE_SECRET',
      ),
    );
    return { sent: false, reason: 'no_unsubscribe_secret' };
  }

  const { subject, html, text } = renderNewsletterWelcome({ unsubscribeUrl: url });

  return sendEmail(
    {
      to: email,
      subject,
      html,
      text,
      headers: {
        // Gmail/Yahoo bulk-sender requirement: the mail client shows its own unsubscribe
        // control and POSTs to the URL, so it must work without the recipient loading a page.
        'List-Unsubscribe': `<${url}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    },
    log,
  );
}
