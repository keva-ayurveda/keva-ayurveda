/**
 * Consultation messages (client module, see CONSULTATION.md): the "booking received" and "payment received"
 * email and WhatsApp template, each sent at most once per appointment.
 *
 * The send is claimed first: under a row lock on the appointment, the kind is added to
 * `answers._consultation.sent` and committed; only then is anything sent. A crash after the claim loses one
 * message; it never sends one twice. Never throws. Logs the appointment id, the kind and an error code only:
 * no phone, no email address, no message text.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { sendEmail } from './email';
import { clean, isPhoneOptedOut } from './notifications';
import { normalizePhone } from './phone';
import { isAllowedRecipient, sendTemplate, whatsappConfigured, WhatsAppError } from './whatsapp';
import { safeError } from './whatsapp-bot/inbound';
import type { BotLog } from './whatsapp-bot/outbox';
import { queueBotThanks } from './consultation-thanks';
import {
  formatBookingDate,
  formatRupees,
  stateOf,
  withState,
  type ConsultationState,
  type SendKind,
} from './consultation';
import { consultationEmail } from './emails/consultation-received';

type Log = BotLog;

/** One send (email or WhatsApp template) may take at most this long. */
const SEND_TIMEOUT_MS = 10_000;
/** `defaultLanguage` of brand/whatsapp/templates.json; must match the approved templates exactly. */
const TEMPLATE_LANGUAGE = 'en_US';
const TEMPLATE_NAME: Record<SendKind, string> = {
  booking_received: 'consultation_booking_received',
  payment_received: 'consultation_payment_received',
};

/** The state with `kind` marked sent, or null when it already was. Pure; the input is not changed. */
export function claimSend(state: ConsultationState, kind: SendKind): ConsultationState | null {
  if (state.sent.includes(kind)) return null;
  return { ...state, sent: [...state.sent, kind] };
}

interface Claimed {
  name: string;
  email: string | null;
  phone: string | null;
  location: string;
  date: string;
  amount?: string;
  /** False when the patient unticked WhatsApp updates on the form. */
  whatsapp: boolean;
}

async function claim(appointmentId: string, kind: SendKind): Promise<Claimed | null> {
  if (!db) return null;
  const a = schema.appointments;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        name: a.name,
        email: a.email,
        phone: a.phone,
        location: a.location,
        preferredDate: a.preferredDate,
        answers: a.answers,
      })
      .from(a)
      .where(eq(a.id, appointmentId))
      .for('update');
    if (!row) return null;
    const state = stateOf(row.answers);
    if (!state || state.payment === 'refunded') return null; // a refunded booking is closed: nothing more to tell
    const next = claimSend(state, kind);
    if (!next) return null;
    if (kind === 'payment_received' && state.amount === undefined) return null; // nothing to tell
    await tx.update(a).set({ answers: withState(row.answers, next) }).where(eq(a.id, appointmentId));
    return {
      name: row.name ?? '',
      email: row.email,
      phone: row.phone,
      location: row.location ?? '',
      date: row.preferredDate ? formatBookingDate(row.preferredDate) : '',
      whatsapp: state.whatsapp !== false,
      ...(kind === 'payment_received' && state.amount !== undefined ? { amount: formatRupees(state.amount) } : {}),
    };
  });
}

function errorCode(err: unknown): string {
  return err instanceof WhatsAppError ? err.code : safeError(err);
}

/** `sendEmail` takes no abort signal (engine file, not edited): race it with a timer instead. */
function withTimeout<T>(run: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([run, late]).finally(() => clearTimeout(timer));
}

async function sendBookingEmail(appointmentId: string, kind: SendKind, c: Claimed, log: Log): Promise<void> {
  if (!c.email) return;
  const mail = consultationEmail(kind, c);
  // No logger: sendEmail's own log lines print the recipient's address.
  const result = await withTimeout(sendEmail({ to: c.email, ...mail }), SEND_TIMEOUT_MS).catch(() => ({
    sent: false,
    reason: 'error',
  }));
  if (!result.sent && result.reason !== 'not_configured') {
    log.warn({ appointment: appointmentId, kind, err: 'email_failed' }, 'consultation: email not sent');
  }
}

async function sendBookingWhatsApp(appointmentId: string, kind: SendKind, c: Claimed, log: Log): Promise<void> {
  if (!whatsappConfigured || !c.whatsapp) return;
  const phone = normalizePhone(c.phone);
  if (!phone) return;
  try {
    if (await isPhoneOptedOut(phone)) return;
  } catch (err) {
    // Never message a phone whose opt-out we could not check.
    log.warn({ appointment: appointmentId, kind, err: safeError(err) }, 'consultation: opt-out check failed');
    return;
  }
  if (!isAllowedRecipient(phone)) return;
  const params =
    kind === 'payment_received' ? [c.name, c.amount ?? '', c.location, c.date] : [c.name, c.location, c.date];
  try {
    await sendTemplate({
      to: phone,
      template: TEMPLATE_NAME[kind],
      languageCode: TEMPLATE_LANGUAGE,
      bodyParams: params.map((p) => clean(p)),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (err) {
    log.warn({ appointment: appointmentId, kind, err: errorCode(err) }, 'consultation: WhatsApp template not sent');
  }
}

/**
 * Send the message of `kind` for this booking once, by email (when the booking has an address) and WhatsApp. The two
 * run side by side, so a slow or failing one never holds up the other; each is limited to 10 seconds. Then a WhatsApp
 * chat booking that is now confirmed gets the menu's thank-you in its chat, once (lib/consultation-thanks.ts). Call
 * after the booking's own commit, not awaited. Never throws.
 */
export async function notifyConsultation(appointmentId: string, kind: SendKind, log: Log): Promise<void> {
  try {
    const c = await claim(appointmentId, kind);
    if (c) {
      const results = await Promise.allSettled([
        sendBookingEmail(appointmentId, kind, c, log),
        sendBookingWhatsApp(appointmentId, kind, c, log),
      ]);
      for (const r of results) {
        if (r.status === 'rejected') {
          log.error({ appointment: appointmentId, kind, err: safeError(r.reason) }, 'consultation: message not sent');
        }
      }
    }
  } catch (err) {
    log.error({ appointment: appointmentId, kind, err: safeError(err) }, 'consultation: message not sent');
  }
  // After the template, so the chat reads "payment received" before the thank-you. Has its own once-only mark.
  await queueBotThanks(appointmentId, log);
}
