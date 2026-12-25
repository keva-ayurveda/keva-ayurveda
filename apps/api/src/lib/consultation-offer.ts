/**
 * Paying for a chat booking (client module, see CONSULTATION.md): pure rules, no database, no network.
 *
 * A consultation booked in the website chat or on WhatsApp is saved as today, marked `offered`, and handed back
 * with a payment link to the booking page: `/book-consultation#pay=<appointmentId>.<token>`. The token is an HMAC
 * of the appointment id, so nothing is stored for it and the WhatsApp reminder can rebuild the same link. It sits
 * after "#" so it never reaches a server log or the page address analytics records.
 * Unit-tested in src/consultation-offer.test.ts.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { istDate } from './appointments';
import { normalizePhone } from './phone';
import { buildButtons, buildCtaUrl, buildList, type WhatsAppMessageBody } from './whatsapp-messages';
import { formatRupees, type ConsultationFees, type ConsultationInput, type ConsultationState, type PaymentState } from './consultation';

/** The storefront's booking page (apps/storefront/src/app/book-consultation). */
export const CONSULTATION_PAGE_PATH = '/book-consultation';

// ---- The payment link ----

function linkKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('keva-consultation-pay-link').digest();
}

/** The link token for one booking: base64url HMAC-SHA256 of its id (43 characters). */
export function payLinkToken(appointmentId: string, secret: string): string {
  return createHmac('sha256', linkKey(secret)).update(appointmentId).digest('base64url');
}

/** Constant-time check of a presented token against the one this booking's id gives. */
export function payLinkTokenOpens(appointmentId: string, token: string, secret: string): boolean {
  if (!token) return false;
  const want = Buffer.from(payLinkToken(appointmentId, secret));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function payLinkUrl(siteUrl: string, appointmentId: string, token: string): string {
  return `${siteUrl}${CONSULTATION_PAGE_PATH}#pay=${appointmentId}.${token}`;
}

/** A link stops opening the booking once its preferred date is past (India time), unless it is paid. */
export function isLinkExpired(preferredDate: string | null, payment: PaymentState, now: Date): boolean {
  if (!preferredDate || payment === 'paid') return false;
  return preferredDate < istDate(now);
}

// ---- What the page is given ----

export interface LinkDetails {
  name: string;
  /** The 10-digit national number, or '' when the stored phone is not an Indian mobile. */
  phone: string;
  email: string;
  visitType: 'new' | 'followup' | '';
  concern: string;
  location: string;
  preferredDate: string;
}

const MOBILE_RE = /^[6-9]\d{9}$/;

/** The 10 digits of an Indian mobile (+91), or null. */
function indianMobile(raw: string | null): string | null {
  const digits = normalizePhone(raw);
  if (!digits || digits.length !== 12 || !digits.startsWith('91')) return null;
  const national = digits.slice(2);
  return MOBILE_RE.test(national) ? national : null;
}

/**
 * The booking's details for the page's form. The phone is locked only for a WhatsApp booking whose stored phone is
 * an Indian mobile: WhatsApp proved it. A phone typed into the website chat stays editable.
 */
export function linkDetails(row: {
  name: string | null;
  phone: string | null;
  email: string | null;
  topic: string | null;
  location: string | null;
  preferredDate: string | null;
  source: string;
  answers: unknown;
}): { details: LinkDetails; phoneLocked: boolean } {
  const mobile = indianMobile(row.phone);
  const visitType = (row.answers as { visitType?: unknown } | null)?.visitType;
  return {
    details: {
      name: row.name ?? '',
      phone: mobile ?? '',
      email: row.email ?? '',
      visitType: visitType === 'new' || visitType === 'followup' ? visitType : '',
      concern: row.topic ?? '',
      location: row.location ?? '',
      preferredDate: row.preferredDate ?? '',
    },
    phoneLocked: row.source === 'whatsapp' && mobile !== null,
  };
}

/**
 * What `POST /v1/consultation/link` answers. A paid link never expires, so it answers only what the "paid" screen
 * shows (name, centre, date, amount), never the phone, email or concern.
 */
export function linkAnswer(
  row: Parameters<typeof linkDetails>[0] & { heardFrom?: string | null },
  state: ConsultationState,
  thanks: readonly string[] = [],
): {
  details: LinkDetails;
  phoneLocked: boolean;
  payment: PaymentState;
  amount?: number;
  thanks?: string[];
  heard?: true;
} {
  const amount = state.amount !== undefined ? { amount: state.amount } : {};
  // The menu's thank-you for the page's done screen: the clinic's own words, nothing about the patient. `heard`: the
  // source is known (asked on WhatsApp), so the done screen does not ask "How did you hear about us?" again.
  const extra = { ...amount, ...(thanks.length ? { thanks: [...thanks] } : {}), ...(row.heardFrom ? { heard: true as const } : {}) };
  const open = linkDetails(row);
  if (state.payment !== 'paid') return { ...open, payment: state.payment, ...extra };
  const { name, location, preferredDate } = open.details;
  return {
    details: { name, phone: '', email: '', visitType: '', concern: '', location, preferredDate },
    phoneLocked: false,
    payment: state.payment,
    ...extra,
  };
}

// ---- How did you hear about us? ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The longest source answer kept: the menu's option titles are a few words. */
export const HEARD_MAX = 60;

/**
 * `POST /v1/consultation/heard`: the booking, a token that opens it (its link token, or its payment token) and the
 * answer, trimmed. Null for anything else.
 */
export function parseHeard(body: unknown): { appointmentId: string; token: string; heard: string } | null {
  if (!body || typeof body !== 'object') return null;
  const { appointmentId, token, heard } = body as Record<string, unknown>;
  if (typeof appointmentId !== 'string' || !UUID.test(appointmentId)) return null;
  if (typeof token !== 'string' || !token || token.length > 200) return null;
  const answer = typeof heard === 'string' ? heard.trim() : '';
  if (!answer || answer.length > HEARD_MAX) return null;
  return { appointmentId, token, heard: answer };
}

// ---- Writing a chat booking ----

/**
 * A chat booking's answers once the payment buttons are shown: every answer kept, plus the visit type and state.
 * `node`: the menu step that saved it, whose messages thank the customer once the booking is confirmed.
 */
export function offeredAnswers(
  answers: Record<string, unknown>,
  visitType: string | undefined,
  node?: string,
  ask?: string,
): Record<string, unknown> {
  const state: ConsultationState = { payment: 'offered', sent: [], ...(node ? { node } : {}), ...(ask ? { ask } : {}) };
  return { ...answers, ...(visitType ? { visitType } : {}), _consultation: state };
}

/**
 * The menu's thank-you is owed once a chat booking is confirmed (paid online, or set to pay at the centre), once,
 * and only when the step that saved it is known.
 */
export function thanksDue(state: ConsultationState | null): boolean {
  if (!state?.node || state.thanked) return false;
  return state.payment === 'paid' || state.payment === 'unpaid';
}

/**
 * The columns the page's form replaces on a chat booking (the first order from its link, or "pay at the clinic"
 * from the page). The phone only when it is not locked. The WhatsApp tick and the signed-in customer go into the
 * state; the payment state itself is the caller's.
 */
export function linkUpdateValues(
  input: ConsultationInput,
  opts: { phoneLocked: boolean; answers: unknown; state: ConsultationState },
): {
  name: string;
  email: string | null;
  topic: string;
  location: string;
  preferredDate: string;
  phone?: string;
  consentCode?: string;
  answers: Record<string, unknown>;
} {
  const base =
    opts.answers && typeof opts.answers === 'object' && !Array.isArray(opts.answers)
      ? (opts.answers as Record<string, unknown>)
      : {};
  const { whatsapp: _whatsapp, ...rest } = opts.state;
  const state: ConsultationState = {
    ...rest,
    ...(input.whatsappUpdates === false ? { whatsapp: false as const } : {}),
    ...(input.userId ? { userId: input.userId } : {}),
  };
  return {
    name: input.name,
    email: input.email ?? null,
    topic: input.concern,
    location: input.location,
    preferredDate: input.preferredDate,
    ...(opts.phoneLocked ? {} : { phone: input.phone }),
    // the consent given with the form this time (consent, Keva-owned, see CONSENT.md)
    ...(input.consentCode ? { consentCode: input.consentCode } : {}),
    answers: { ...base, visitType: input.visitType, _consultation: state },
  };
}

// ---- Pay at the centre ----

/**
 * What "Pay at centre" does to a booking in this state. `mark`: becomes `unpaid` (an open order is left to lapse,
 * as "Book without paying" does). `already`: it was chosen before, answer the same. `paid`: say it is paid.
 * `ignore`: refunded or not a chat booking.
 */
export function payAtCentreDecision(state: PaymentState | null): 'mark' | 'already' | 'paid' | 'ignore' {
  if (state === 'offered' || state === 'pending') return 'mark';
  if (state === 'unpaid') return 'already';
  if (state === 'paid') return 'paid';
  return 'ignore';
}

// ---- The offer ----

/** What paying online saves, in paise; 0 when the two fees are equal (no discount to show). */
export function offerSaving(fees: ConsultationFees): number {
  return Math.max(0, fees.clinicFee - fees.onlineFee);
}

/**
 * What the website chat is handed when it saved an offered booking. Amounts in paise. The route adds `thanks`, the
 * menu's thank-you, which the chat shows after the visitor chooses how to pay.
 */
export interface ChatOffer {
  appointmentId: string;
  token: string;
  clinicFee: number;
  onlineFee: number;
  location: string;
  preferredDate: string;
  concern: string;
}

// ---- WhatsApp ----

/** Reply ids starting with this are the "Pay at centre" button, handled before the menu runner. */
export const PAY_AT_CENTRE_ID_PREFIX = '__clinic:';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function payAtCentreReplyId(appointmentId: string): string {
  return `${PAY_AT_CENTRE_ID_PREFIX}${appointmentId}`;
}

/** The booking a "Pay at centre" tap is for, or null for any other reply. */
export function appointmentIdFromReplyId(replyId: string | undefined): string | null {
  if (!replyId?.startsWith(PAY_AT_CENTRE_ID_PREFIX)) return null;
  const id = replyId.slice(PAY_AT_CENTRE_ID_PREFIX.length);
  return UUID_RE.test(id) ? id : null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-23" → "Wed, 23 Dec": the way the menu lists its days. */
export function shortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return `${WEEKDAYS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]}`;
}

/**
 * The two messages that follow a WhatsApp consultation booking: a link button to pay online (the saving shown when
 * there is one), then a reply button to pay at the centre. A message carries one link button at most, and reply
 * buttons cannot open links, so they are two messages.
 */
export function offerMessages(
  o: { appointmentId: string; concern: string; location: string; preferredDate: string; url: string },
  fees: ConsultationFees,
): WhatsAppMessageBody[] {
  const saving = offerSaving(fees);
  const online = formatRupees(fees.onlineFee);
  const lines = ['Your appointment', `${o.concern} · ${o.location}`, shortDate(o.preferredDate)];
  const body =
    lines.join('\n') +
    (saving > 0
      ? `\n\n🏷 Save ${formatRupees(saving)}: pay ${online} online instead of ${formatRupees(fees.clinicFee)} at the centre`
      : '');
  return [
    buildCtaUrl({ body, displayText: `Pay ${online} now`, url: o.url }),
    buildButtons({
      body: 'Prefer to pay at the centre?',
      buttons: [{ id: payAtCentreReplyId(o.appointmentId), title: 'Pay at centre' }],
    }),
  ];
}

/** `fees` null (the settings row unusable): the amount is left out rather than guessed. */
export function payAtCentreText(o: { location: string; preferredDate: string }, fees: ConsultationFees | null): string {
  const amount = fees ? ` ${formatRupees(fees.clinicFee)}` : '';
  return `Your appointment at ${o.location} on ${shortDate(o.preferredDate)} is booked. Please pay${amount} at the centre 🙏`;
}

export const ALREADY_PAID_TEXT = 'Your payment is already received ✅';

// ---- How did you hear about us? (asked after the booking) ----

/** Reply ids starting with this answer an after-booking question for one booking: `__heard:<appointmentId>:<optionId>`. */
export const HEARD_ID_PREFIX = '__heard:';

export function heardReplyId(appointmentId: string, optionId: string): string {
  return `${HEARD_ID_PREFIX}${appointmentId}:${optionId}`;
}

/** The booking and option an after-booking answer is for, or null for any other reply. */
export function heardFromReplyId(replyId: string | undefined): { appointmentId: string; optionId: string } | null {
  if (!replyId?.startsWith(HEARD_ID_PREFIX)) return null;
  const rest = replyId.slice(HEARD_ID_PREFIX.length);
  const appointmentId = rest.slice(0, 36);
  const optionId = rest.slice(37);
  return UUID_RE.test(appointmentId) && rest[36] === ':' && optionId ? { appointmentId, optionId } : null;
}

/** The menu's after-booking question as a list whose rows answer it for this booking. */
export function heardQuestion(
  prompt: { body: string; header?: string; button?: string; options: { id: string; title: string; description?: string }[] },
  appointmentId: string,
): WhatsAppMessageBody {
  return buildList({
    ...(prompt.header ? { header: prompt.header } : {}),
    body: prompt.body,
    button: prompt.button || 'Choose',
    sections: [
      {
        rows: prompt.options.map((o) => ({
          id: heardReplyId(appointmentId, o.id),
          title: o.title,
          ...(o.description ? { description: o.description } : {}),
        })),
      },
    ],
  });
}

/** The reply once the question is answered. */
export const HEARD_THANKS_TEXT = 'Thank you for letting us know 🙏';

export function reminderText(o: { location: string; preferredDate: string }): string {
  return `Just a reminder: your appointment at ${o.location} on ${shortDate(o.preferredDate)} is not confirmed yet.`;
}

const HOUR_MS = 60 * 60_000;
/** The reminder goes this long after the offer, and no later than REMINDER_LAST_MS. */
export const REMINDER_AFTER_MS = 2 * HOUR_MS;
export const REMINDER_LAST_MS = 22 * HOUR_MS;
/** Free-form WhatsApp messages are allowed within 24 hours of the customer's last message; kept an hour short. */
const WINDOW_MS = 23 * HOUR_MS;

/** Reminders go out only while the clinics are open (8 am to 8 pm, India time): a booking made late waits till morning. */
const REMINDER_OPEN_HOUR = 8;
const REMINDER_CLOSE_HOUR = 20;
const IST_OFFSET_MS = 330 * 60_000;

/**
 * One reminder, 2 to 22 hours after an offer nobody answered, while a free-form message is still allowed, during
 * clinic hours, and only while the booking's link still opens (its date not yet past).
 */
export function reminderDue(
  b: { createdAt: Date; state: ConsultationState; preferredDate?: string | null },
  lastInboundAt: Date | null,
  now: Date,
): boolean {
  if (b.state.payment !== 'offered' || b.state.reminded) return false;
  const age = now.getTime() - b.createdAt.getTime();
  if (age < REMINDER_AFTER_MS || age > REMINDER_LAST_MS) return false;
  const hour = new Date(now.getTime() + IST_OFFSET_MS).getUTCHours();
  if (hour < REMINDER_OPEN_HOUR || hour >= REMINDER_CLOSE_HOUR) return false;
  if (isLinkExpired(b.preferredDate ?? null, b.state.payment, now)) return false;
  return withinReplyWindow(lastInboundAt, now);
}

/** True while a free-form WhatsApp message may still go to a customer who last wrote at `lastInboundAt`. */
export function withinReplyWindow(lastInboundAt: Date | null, now: Date): boolean {
  return !!lastInboundAt && now.getTime() - lastInboundAt.getTime() < WINDOW_MS;
}

/** True while a person has the customer's WhatsApp chat (`wa_sessions.mode`): the bot sends nothing of its own. */
export function inHumanMode(s: { mode: string; humanUntil: Date | null }, now: Date): boolean {
  return s.mode === 'human' && !!s.humanUntil && s.humanUntil.getTime() > now.getTime();
}

