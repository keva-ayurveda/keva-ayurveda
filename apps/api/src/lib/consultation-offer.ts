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
import type { ConsultationFees, ConsultationInput, ConsultationState, PaymentState } from './consultation';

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

// ---- Writing a chat booking ----

/** A chat booking's answers once the payment buttons are shown: every answer kept, plus the visit type and state. */
export function offeredAnswers(answers: Record<string, unknown>, visitType: string | undefined): Record<string, unknown> {
  const state: ConsultationState = { payment: 'offered', sent: [] };
  return { ...answers, ...(visitType ? { visitType } : {}), _consultation: state };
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

/** What the website chat is handed when it saved an offered booking. Amounts in paise. */
export interface ChatOffer {
  appointmentId: string;
  token: string;
  clinicFee: number;
  onlineFee: number;
  location: string;
  preferredDate: string;
  concern: string;
}
