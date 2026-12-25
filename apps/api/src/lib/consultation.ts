/**
 * Consultation booking: pure rules (client module, see CONSULTATION.md). No database, no network.
 * The booking form's body, the two fees, the guest token, the two message texts and the small
 * state kept in `answers._consultation`. Unit-tested in src/consultation.test.ts.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { normalizePhone } from './phone';
import { istDate } from './appointments';

// ---- Booking form (POST /v1/consultation/book and /pay) ----

/** How far ahead a consultation may be booked: today and the next five days, as the chat and WhatsApp menus offer. */
export const CONSULTATION_MAX_DAYS = 5;

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Strict body of the booking form. `website` is the honeypot. Dates are judged in India time. */
export function consultationSchema(now: Date = new Date()) {
  const today = istDate(now);
  const last = addDaysIso(today, CONSULTATION_MAX_DAYS);
  return z
    .object({
      name: z.string().trim().min(1).max(80),
      phone: z
        .string()
        .trim()
        .max(32)
        .transform((v, ctx) => {
          const normalized = normalizePhone(v);
          if (!normalized) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'not a valid phone number' });
            return z.NEVER;
          }
          return normalized;
        }),
      email: z
        .union([z.literal(''), z.string().trim().toLowerCase().email().max(254)])
        .optional()
        .transform((v) => (v ? v : undefined)),
      visitType: z.enum(['new', 'followup']),
      concern: z.string().trim().min(1).max(120),
      note: optionalText(500),
      location: z.string().trim().min(1).max(120),
      preferredDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
        .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && addDaysIso(d, 0) === d, 'not a real date')
        .refine((d) => d >= today && d <= last, `must be between ${today} and ${last}`),
      heardFrom: optionalText(80),
      whatsappUpdates: z.boolean().optional(),
      // The contact / DND tick box (consultation, Keva-owned; saved as answers._consent, see APPOINTMENTS.md)
      contactConsent: z.boolean().optional(),
      website: z.literal('').optional(),
    })
    .strict();
}

export interface ConsultationInput {
  name: string;
  phone: string;
  email?: string;
  visitType: 'new' | 'followup';
  concern: string;
  note?: string;
  location: string;
  preferredDate: string;
  heardFrom?: string;
  /** The form's WhatsApp tick box. Only `false` changes anything: no WhatsApp message for this booking. */
  whatsappUpdates?: boolean;
  /** The form's "authorise Keva to contact me (overrides DND)" tick box; saved with the booking as answers._consent. */
  contactConsent?: boolean;
  /** Set by the route, never read from the body: the consent recorded with this submission (consents.code). */
  consentCode?: string | null;
  /** Set by the route from the bearer token, never read from the body: the signed-in customer who booked. */
  userId?: string;
}

export type ConsultationParse =
  | { kind: 'ok'; data: ConsultationInput }
  | { kind: 'honeypot' }
  | { kind: 'invalid'; fields: string[] };

/** A filled honeypot is recognised first, so a bot gets the same silent success whatever else it sent. */
export function parseConsultation(body: unknown, now: Date = new Date()): ConsultationParse {
  if (body && typeof body === 'object') {
    const trap = (body as { website?: unknown }).website;
    if (trap !== undefined && trap !== null && trap !== '') return { kind: 'honeypot' };
  }
  const parsed = consultationSchema(now).safeParse(body);
  if (parsed.success) {
    const { website: _website, ...data } = parsed.data;
    return { kind: 'ok', data };
  }
  const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'body')))];
  return { kind: 'invalid', fields };
}

// ---- Fees (settings row, integer paise) ----

export const CONSULTATION_SETTINGS_KEY = 'consultation';
const MAX_FEE_PAISE = 10_000_000;
/** Razorpay refuses an order under 100 paise (₹1), so a smaller online fee could never be paid. */
const MIN_ONLINE_FEE_PAISE = 100;

export interface ConsultationFees {
  clinicFee: number;
  onlineFee: number;
}

/** Null unless both fees are integers and 100 <= onlineFee <= clinicFee <= 10_000_000. */
export function parseConsultationFees(value: unknown): ConsultationFees | null {
  if (!value || typeof value !== 'object') return null;
  const { clinicFee, onlineFee } = value as Record<string, unknown>;
  if (!Number.isInteger(clinicFee) || !Number.isInteger(onlineFee)) return null;
  const clinic = clinicFee as number;
  const online = onlineFee as number;
  if (online < MIN_ONLINE_FEE_PAISE || online > clinic || clinic > MAX_FEE_PAISE) return null;
  return { clinicFee: clinic, onlineFee: online };
}

/** The admin PUT body: exactly `{ clinicFee, onlineFee }` (paise), valid fees, no other key. Null when refused. */
export function parseFeesBody(body: unknown): ConsultationFees | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 2 || !keys.includes('clinicFee') || !keys.includes('onlineFee')) return null;
  return parseConsultationFees(body);
}

// ---- Guest token (lets a guest finish or release their own booking) ----

/** The stored form of a guest token (hex SHA-256). Also used for a chat booking's link token (consultation-offer). */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

/** Constant-time check of a presented token against the stored hash. */
export function tokenMatches(token: string, hash: string): boolean {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---- Wording ----

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "₹400", "₹1,299.50", "₹1,00,000": Indian digit grouping, ".00" dropped. */
export function formatRupees(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const digits = String(rupees);
  const head = digits.slice(0, -3);
  const grouped = (head ? head.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + digits.slice(-3);
  return `₹${grouped}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** "2026-12-22" becomes "22 Dec 2026". */
export function formatBookingDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

export function bookingReceivedText(v: { location: string; date: string }): string {
  return `Your booking with Keva Ayurveda at ${v.location} for ${v.date} is received. Our assistant will contact you shortly.`;
}

export function paymentReceivedText(v: { amount: string; location: string; date: string }): string {
  return `We received your payment of ${v.amount}. Your booking with Keva Ayurveda at ${v.location} for ${v.date} is received. Our assistant will contact you shortly.`;
}

// ---- State kept in answers._consultation ----

export type SendKind = 'booking_received' | 'payment_received';

/**
 * `offered`: a chat booking (website chat or WhatsApp) was shown "Pay now" and "Pay at centre" and has not chosen.
 * `refunded`: the whole payment was refunded (Razorpay dashboard); `amount` stays as it was paid.
 */
export type PaymentState = 'offered' | 'pending' | 'paid' | 'unpaid' | 'refunded';
const PAYMENT_STATES: readonly string[] = ['offered', 'pending', 'paid', 'unpaid', 'refunded'];

export interface ConsultationState {
  payment: PaymentState;
  amount?: number;
  sent: SendKind[];
  /** Present only as `false`: the patient unticked WhatsApp updates, so no template is sent (email still is). */
  whatsapp?: false;
  /** The signed-in customer who made the booking; absent for a guest. Their account page lists these. */
  userId?: string;
  /** Present only as `true`: the WhatsApp payment reminder was sent for this offered booking. */
  reminded?: true;
  /** A chat booking: the menu step that saved it. Its messages (the thank-you) follow once the booking is confirmed. */
  node?: string;
  /** Present only as `true`: that thank-you was queued on WhatsApp, so it is not sent again. */
  thanked?: true;
  /** A chat booking: the menu question asked after it is confirmed ("How did you hear about us?"). */
  ask?: string;
}

const SEND_KINDS: readonly string[] = ['booking_received', 'payment_received'];

/** The module's state on an appointment's `answers`, or null when absent or malformed. */
export function stateOf(answers: unknown): ConsultationState | null {
  if (!answers || typeof answers !== 'object') return null;
  const raw = (answers as Record<string, unknown>)._consultation;
  if (!raw || typeof raw !== 'object') return null;
  const { payment, amount, sent, whatsapp, userId, reminded, node, thanked, ask } = raw as Record<string, unknown>;
  if (typeof payment !== 'string' || !PAYMENT_STATES.includes(payment)) return null;
  const state: ConsultationState = {
    payment: payment as PaymentState,
    sent: Array.isArray(sent) ? (sent.filter((k) => SEND_KINDS.includes(k)) as SendKind[]) : [],
  };
  if (typeof amount === 'number' && Number.isInteger(amount)) state.amount = amount;
  if (whatsapp === false) state.whatsapp = false;
  if (typeof userId === 'string' && userId) state.userId = userId;
  if (reminded === true) state.reminded = true;
  if (typeof node === 'string' && node) state.node = node;
  if (thanked === true) state.thanked = true;
  if (typeof ask === 'string' && ask) state.ask = ask;
  return state;
}

/**
 * One appointment as the customer's account page shows it. `limited` rows were matched by the account's verified
 * email or phone only (a guest booking, the website chat, the old enquiry form): the details were typed in, not
 * proven, so they carry no concern and no visit type. Amount in paise, present once paid or refunded.
 */
export interface MyConsultation {
  id: string;
  /** 'website' | 'whatsapp' | 'chatbot' */
  source: string;
  limited: boolean;
  location: string;
  preferredDate: string | null;
  visitType: string | null;
  concern: string;
  /** The appointment's own status: 'new' | 'confirmed' | 'completed' | 'no_show' | 'cancelled'. */
  status: string;
  /** Null for an appointment not made on the booking page (it has no payment state). */
  payment: PaymentState | null;
  amount?: number;
  /** ISO time the front desk confirmed for, when set. */
  confirmedFor: string | null;
  createdAt: string;
}

/** The last 10 digits of a phone in any format, or null when it has fewer: how the shop compares phones too. */
export function phoneTail(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export interface MyConsultationRow {
  id: string;
  source: string;
  phone: string | null;
  waUserId: string | null;
  location: string | null;
  preferredDate: string | null;
  topic: string | null;
  status: string;
  answers: unknown;
  confirmedFor: Date | null;
  createdAt: Date;
}

/**
 * An appointment row for this customer's list. Full details when they made it signed in (`userId` on the row), or
 * when it came through WhatsApp from their verified number (WhatsApp itself proves who sent it). Anything else the
 * query matched is `limited`.
 */
export function toMyConsultation(row: MyConsultationRow, viewer: { userId: string; phone: string | null }): MyConsultation {
  const state = stateOf(row.answers);
  const tail = phoneTail(viewer.phone);
  const own = state?.userId === viewer.userId;
  const fromTheirWhatsApp =
    row.source === 'whatsapp' && tail !== null && (phoneTail(row.waUserId) === tail || phoneTail(row.phone) === tail);
  const full = own || fromTheirWhatsApp;
  const visitType = (row.answers as { visitType?: unknown } | null)?.visitType;
  return {
    id: row.id,
    source: row.source,
    limited: !full,
    location: row.location ?? '',
    preferredDate: row.preferredDate,
    visitType: full && typeof visitType === 'string' ? visitType : null,
    concern: full ? (row.topic ?? '') : '',
    status: row.status,
    payment: state?.payment ?? null,
    ...(state?.amount !== undefined ? { amount: state.amount } : {}),
    confirmedFor: row.confirmedFor ? row.confirmedFor.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `answers` with the module's state replaced; every other key is kept. */
export function withState(answers: unknown, state: ConsultationState): Record<string, unknown> {
  const base = answers && typeof answers === 'object' && !Array.isArray(answers) ? (answers as Record<string, unknown>) : {};
  return { ...base, _consultation: state };
}
