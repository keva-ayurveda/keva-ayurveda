/**
 * Paying for a chat booking (client module, see CONSULTATION.md): the database side. The decisions are the pure
 * rules in ./consultation-offer; this file reads and writes `appointments` and `consultation_payments` under the
 * module's usual lock order (the appointment row here; a payment row is only ever inserted after it).
 * Nothing here logs health data, a phone number or message text.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { DbTx } from './inventory';
import { isFeatureEnabled } from './feature-flags';
import { razorpayConfigured } from './razorpay';
import { stateOf, withState, type ConsultationFees, type ConsultationInput, type ConsultationState } from './consultation';
import { loadConsultationFees } from './consultation-payments';
import { linkDetails, linkUpdateValues, payAtCentreDecision, payLinkTokenOpens } from './consultation-offer';
import { webChatSecret } from './whatsapp-bot/web';

const a = schema.appointments;

/** Only bookings made in a chat carry a payment link. */
const CHAT_SOURCES: ReadonlySet<string> = new Set(['chatbot', 'whatsapp']);

const linkColumns = {
  id: a.id,
  source: a.source,
  name: a.name,
  phone: a.phone,
  email: a.email,
  topic: a.topic,
  location: a.location,
  preferredDate: a.preferredDate,
  answers: a.answers,
  waUserId: a.waUserId,
  heardFrom: a.heardFrom,
};

export interface LinkRow {
  id: string;
  source: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  topic: string | null;
  location: string | null;
  preferredDate: string | null;
  answers: unknown;
  waUserId: string | null;
  heardFrom: string | null;
}

export interface LinkBooking {
  row: LinkRow;
  state: ConsultationState;
}

function openable(row: LinkRow | undefined): LinkBooking | null {
  if (!row || !CHAT_SOURCES.has(row.source)) return null;
  const state = stateOf(row.answers);
  return state ? { row, state } : null;
}

/**
 * The fees to offer, or null when no offer is made: `appointments` or `consultation_payments` off, Razorpay keys
 * missing, or the fees row unusable. Never throws: an offer that cannot be checked is simply not made, and the
 * booking is saved as before.
 */
export async function offerFees(): Promise<ConsultationFees | null> {
  if (!db || !razorpayConfigured) return null;
  try {
    if (!(await isFeatureEnabled('appointments'))) return null;
    if (!(await isFeatureEnabled('consultation_payments'))) return null;
    return await loadConsultationFees();
  } catch {
    return null;
  }
}

/** The chat booking a link opens, or null (a wrong token is refused before any database read). */
export async function loadLinkBooking(appointmentId: string, token: string): Promise<LinkBooking | null> {
  if (!db || !payLinkTokenOpens(appointmentId, token, webChatSecret())) return null;
  const [row] = await db.select(linkColumns).from(a).where(eq(a.id, appointmentId)).limit(1);
  return openable(row);
}

/**
 * "Pay at centre", under the appointment row lock, inside the caller's transaction. `waUserId` (WhatsApp) must be
 * the booking's own sender. With `input` (the page's form) the details are replaced first, also when the centre was
 * already chosen. Sends nothing: the caller decides who is told.
 */
export async function choosePayAtCentre(
  tx: DbTx,
  appointmentId: string,
  opts: { waUserId?: string; input?: ConsultationInput },
): Promise<'marked' | 'already' | 'paid' | 'ignore'> {
  const [row] = await tx.select(linkColumns).from(a).where(eq(a.id, appointmentId)).for('update');
  const booking = openable(row);
  if (!booking) return 'ignore';
  if (opts.waUserId !== undefined && booking.row.waUserId !== opts.waUserId) return 'ignore';
  const decision = payAtCentreDecision(booking.state.payment);
  if (decision === 'ignore' || decision === 'paid') return decision;

  let answers: unknown = booking.row.answers;
  let state = booking.state;
  let columns = {};
  if (opts.input) {
    const { answers: next, ...rest } = linkUpdateValues(opts.input, {
      phoneLocked: linkDetails(booking.row).phoneLocked,
      answers,
      state,
    });
    answers = next;
    state = stateOf(next) ?? state;
    columns = rest;
  }
  if (decision === 'mark' || opts.input) {
    await tx
      .update(a)
      .set({ ...columns, answers: withState(answers, { ...state, payment: 'unpaid' }), updatedAt: new Date() })
      .where(eq(a.id, appointmentId));
  }
  return decision === 'mark' ? 'marked' : 'already';
}

/**
 * The first Razorpay order for a chat booking, made through its link: under the appointment row lock, a booking still
 * `offered` or `unpaid` takes the form's details, becomes `pending`, and gets its payment row (with the link token's
 * hash, so the existing retry and release paths accept the same token). Anything else answers `not_open`.
 */
export async function startLinkOrder(
  appointmentId: string,
  input: ConsultationInput,
  order: { providerOrderId: string; amount: number; currency: string; tokenHash: string },
): Promise<'started' | 'not_open'> {
  if (!db) throw new Error('database not configured');
  return db.transaction(async (tx) => {
    const [row] = await tx.select(linkColumns).from(a).where(eq(a.id, appointmentId)).for('update');
    const booking = openable(row);
    if (!booking || (booking.state.payment !== 'offered' && booking.state.payment !== 'unpaid')) return 'not_open';
    const { answers, ...columns } = linkUpdateValues(input, {
      phoneLocked: linkDetails(booking.row).phoneLocked,
      answers: booking.row.answers,
      state: booking.state,
    });
    const state = stateOf(answers) ?? booking.state;
    await tx
      .update(a)
      .set({ ...columns, answers: withState(answers, { ...state, payment: 'pending' }), updatedAt: new Date() })
      .where(eq(a.id, appointmentId));
    await tx.insert(schema.consultationPayments).values({ appointmentId, ...order });
    return 'started';
  });
}
