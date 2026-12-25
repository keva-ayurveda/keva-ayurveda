import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { getAuthUser } from '../lib/auth';
import { isFeatureEnabled } from '../lib/feature-flags';
import { fetchPayment, razorpay, razorpayConfigured, razorpayKeyId, verifyPaymentSignature } from '../lib/razorpay';
import { safeError } from '../lib/whatsapp-bot/inbound';
import { hashToken, newToken, parseConsultation, phoneTail, toMyConsultation, type ConsultationInput } from '../lib/consultation';
import { recordFormConsent } from '../lib/consent';
import { isLinkExpired, linkAnswer, parseHeard, payLinkToken, payLinkTokenOpens } from '../lib/consultation-offer';
import { choosePayAtCentre, loadLinkBooking, startLinkOrder } from '../lib/consultation-link';
import { loadWhatsappBotFlow } from '../lib/whatsapp-bot/flow';
import { thanksTexts, webChatSecret } from '../lib/whatsapp-bot/web';
import { notifyConsultation } from '../lib/consultation-notify';
import { captureAppointmentCreated } from '../lib/posthog';
import { alertStaff } from '../lib/staff-alert'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import { fetchOrderPayments, type OrderPayment } from '../lib/consultation-razorpay';
import {
  bookingPaymentState,
  bookingValues,
  confirmConsultationPayment,
  decidePay,
  insertBookingWithOrder,
  insertOrder,
  latestPayment,
  loadConsultationFees,
  releaseBooking,
  tokenOpens,
} from '../lib/consultation-payments';

/**
 * Book your consultation: public routes (client module, see CONSULTATION.md).
 *
 *   GET  /v1/consultation/config       -> { bookingEnabled: true, paymentEnabled, clinicFee, onlineFee }
 *   POST /v1/consultation/book         booking form -> { ok: true, appointmentId, token }   (token: for `heard`)
 *   POST /v1/consultation/pay          booking form [+ appointmentId, token] ->
 *                                        { status: 'pay', appointmentId, token, orderId, amount, currency, keyId }
 *                                        | { status: 'paid' }   (409 `refunded` for a refunded booking)
 *   POST /v1/consultation/pay/verify   { razorpay_order_id, razorpay_payment_id, razorpay_signature } -> { ok: true }
 *   POST /v1/consultation/pay/release  { appointmentId, token } -> { ok: true }
 *   POST /v1/consultation/link         { appointmentId, token } -> { details, phoneLocked, payment, amount?, thanks? }
 *                                        (a chat booking's payment link; 410 `expired` after its date; `thanks`: the
 *                                        menu's thank-you texts for the done screen)
 *   POST /v1/consultation/link/clinic  { appointmentId, token, details? }
 *                                        -> { ok: true, result: 'marked' | 'already' | 'paid' }   (pay at the centre)
 *   POST /v1/consultation/heard        { appointmentId, token, heard } -> { ok: true }
 *                                        ("How did you hear about us?", answered after the booking: kept only when
 *                                        the booking has no source yet. The token is the booking's link token, or
 *                                        its payment token)
 *
 * `pay` with `appointmentId` + `token` and no payment row yet is the first order for a chat booking made through its
 * link (lib/consultation-link.ts): the form's details replace the booking's, then the order and payment row follow.
 *
 * Every route needs the `appointments` flag (404 `not_found` when off) and a database (503). `pay` and the fees in
 * `config` also need `consultation_payments`; `verify` does not, so money already taken always confirms. The amount
 * is the online fee from the `consultation` settings row, read here; no request field carries an amount. Only `link`
 * echoes stored booking data, to the holder of its link (a paid booking: name, centre, date and amount only). Logs
 * carry ids and error codes only: no phone, no health data.
 */

// Per IP. book and pay: 5/min, as POST /v1/appointments (a person books once; the brake on junk). config is a
// page-load read behind carrier NAT: 60/min. verify and release follow a pay: 20/min.
const perMinute = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });
const BOOK_LIMIT = perMinute(5);
const CONFIG_LIMIT = perMinute(60);
const FOLLOW_UP_LIMIT = perMinute(20);

const retryFields = z
  .object({
    appointmentId: z.string().uuid().optional(),
    token: z.string().min(1).max(128).optional(),
  })
  .refine((v) => !v.appointmentId === !v.token, 'appointmentId and token go together');

const verifyBody = z
  .object({
    razorpay_order_id: z.string().min(1).max(64),
    razorpay_payment_id: z.string().min(1).max(64),
    razorpay_signature: z.string().min(1).max(256),
  })
  .strict();

const releaseBody = z.object({ appointmentId: z.string().uuid(), token: z.string().min(1).max(128) }).strict();
const linkBody = releaseBody;
const clinicBody = z
  .object({ appointmentId: z.string().uuid(), token: z.string().min(1).max(128), details: z.unknown().optional() })
  .strict();

const notFound = (reply: FastifyReply) => reply.code(404).send({ error: 'not_found' });

/** The retry fields split off the booking form, which is parsed strictly on its own. */
function splitRetry(body: unknown): { form: unknown; retry: unknown } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { form: body, retry: {} };
  const { appointmentId, token, ...form } = body as Record<string, unknown>;
  return { form, retry: { appointmentId, token } };
}

/** The booking with the signed-in customer's id, when the request carries a valid sign-in. A guest is unchanged. */
async function withCustomer(req: FastifyRequest, data: ConsultationInput): Promise<ConsultationInput> {
  let input = data;
  try {
    const user = await getAuthUser(req);
    if (user) input = { ...data, userId: user.id };
  } catch {
    // a sign-in that cannot be checked never stops a booking
  }
  // The form's two tick boxes, as a consent record with its own code (consent, Keva-owned, see CONSENT.md).
  const consentCode = await recordFormConsent(req, input, 'consultation_form');
  return consentCode ? { ...input, consentCode } : input;
}

export async function consultationRoutes(app: FastifyInstance) {
  app.get('/v1/consultation/config', CONFIG_LIMIT, async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const fees =
      razorpayConfigured && (await isFeatureEnabled('consultation_payments')) ? await loadConsultationFees() : null;
    reply.header('cache-control', 'public, max-age=30, s-maxage=60');
    return {
      bookingEnabled: true,
      paymentEnabled: fees !== null,
      clinicFee: fees?.clinicFee ?? null,
      onlineFee: fees?.onlineFee ?? null,
    };
  });

  // The signed-in customer's appointments, newest first, for their account page: the ones they booked signed in,
  // and the ones whose phone or email is the account's own. Only Supabase-verified identities are matched (the
  // rule the shop's order history uses); which of them show full details is decided by `toMyConsultation`.
  app.get('/v1/consultation/mine', FOLLOW_UP_LIMIT, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const user = await getAuthUser(req);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    const a = schema.appointments;
    const matchers = [sql`${a.answers} -> '_consultation' ->> 'userId' = ${user.id}`];
    const tail = phoneTail(user.phone);
    if (tail) {
      matchers.push(sql`right(regexp_replace(coalesce(${a.phone}, ''), '\\D', '', 'g'), 10) = ${tail}`);
      matchers.push(sql`right(regexp_replace(coalesce(${a.waUserId}, ''), '\\D', '', 'g'), 10) = ${tail}`);
    }
    if (user.email) matchers.push(sql`lower(${a.email}) = ${user.email.toLowerCase()}`);
    const rows = await db
      .select({
        id: a.id,
        source: a.source,
        phone: a.phone,
        waUserId: a.waUserId,
        location: a.location,
        preferredDate: a.preferredDate,
        topic: a.topic,
        status: a.status,
        answers: a.answers,
        confirmedFor: a.confirmedFor,
        createdAt: a.createdAt,
      })
      .from(a)
      .where(and(eq(a.kind, 'appointment'), or(...matchers)))
      .orderBy(desc(a.createdAt))
      .limit(50);
    return rows.map((row) => toMyConsultation(row, { userId: user.id, phone: user.phone }));
  });

  app.post('/v1/consultation/book', BOOK_LIMIT, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const parsed = parseConsultation(req.body);
    if (parsed.kind === 'honeypot') return { ok: true };
    if (parsed.kind === 'invalid') return reply.code(400).send({ error: 'invalid', fields: parsed.fields });
    const [row] = await db
      .insert(schema.appointments)
      .values(bookingValues(await withCustomer(req, parsed.data), 'unpaid'))
      .returning({ id: schema.appointments.id });
    if (!row) return { ok: true };
    captureAppointmentCreated(
      { id: row.id, kind: 'appointment', source: 'website', location: parsed.data.location, preferredDate: parsed.data.preferredDate },
      { payment: 'unpaid', via: 'book' },
      req.log,
    );
    void notifyConsultation(row.id, 'booking_received', req.log);
    // appointments (Keva-owned module, see APPOINTMENTS.md): email the staff about the new request
    void alertStaff(row.id, req.log);
    // Lets the done screen send "How did you hear about us?" for this booking only.
    return { ok: true, appointmentId: row.id, token: payLinkToken(row.id, webChatSecret()) };
  });

  app.post('/v1/consultation/pay', BOOK_LIMIT, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    if (!(await isFeatureEnabled('consultation_payments'))) return notFound(reply);
    if (!razorpayConfigured) return reply.code(503).send({ error: 'payment_unavailable' });
    const fees = await loadConsultationFees();
    if (!fees) return reply.code(409).send({ error: 'fees_not_set' });
    const fee = fees.onlineFee;

    const { form, retry: rawRetry } = splitRetry(req.body);
    const parsed = parseConsultation(form);
    if (parsed.kind === 'honeypot') return { ok: true };
    const retry = retryFields.safeParse(rawRetry);
    if (parsed.kind === 'invalid' || !retry.success) {
      const fields = [...(parsed.kind === 'invalid' ? parsed.fields : []), ...(retry.success ? [] : ['token'])];
      return reply.code(400).send({ error: 'invalid', fields });
    }

    // ---- First attempt: the order first, then the booking and its payment row together. ----
    if (!retry.data.appointmentId || !retry.data.token) {
      const appointmentId = randomUUID();
      const { token, hash } = newToken();
      let providerOrderId: string;
      try {
        providerOrderId = await createConsultationOrder(appointmentId, fee);
      } catch (err) {
        // Nothing saved: the page falls back to a plain booking.
        req.log.error({ err: safeError(err) }, 'consultation: Razorpay order not created');
        return reply.code(502).send({ error: 'payment_unavailable' });
      }
      await insertBookingWithOrder(appointmentId, await withCustomer(req, parsed.data), {
        providerOrderId,
        amount: fee,
        currency: 'INR',
        tokenHash: hash,
      });
      captureAppointmentCreated(
        { id: appointmentId, kind: 'appointment', source: 'website', location: parsed.data.location, preferredDate: parsed.data.preferredDate },
        { payment: 'pending', via: 'pay' },
        req.log,
      );
      // appointments (Keva-owned module, see APPOINTMENTS.md): email the staff about the new request
      void alertStaff(appointmentId, req.log);
      return payAnswer(appointmentId, token, { providerOrderId, amount: fee, currency: 'INR' });
    }

    // ---- Retry: the token must open this booking's payment row. Never a second booking. ----
    const { appointmentId, token } = retry.data;
    const prior = await latestPayment(appointmentId);

    // ---- A chat booking's first order, through its payment link (no payment row yet). ----
    if (!prior) {
      const booking = await loadLinkBooking(appointmentId, token);
      if (!booking || isLinkExpired(booking.row.preferredDate, booking.state.payment, new Date())) {
        return notFound(reply);
      }
      if (booking.state.payment === 'paid') return { status: 'paid' as const };
      if (booking.state.payment === 'refunded') return reply.code(409).send({ error: 'refunded' });
      let providerOrderId: string;
      try {
        providerOrderId = await createConsultationOrder(appointmentId, fee);
      } catch (err) {
        // Nothing changed: the booking stays as the chat left it.
        req.log.error({ err: safeError(err) }, 'consultation: Razorpay order not created');
        return reply.code(502).send({ error: 'payment_unavailable' });
      }
      const started = await startLinkOrder(appointmentId, await withCustomer(req, parsed.data), {
        providerOrderId,
        amount: fee,
        currency: 'INR',
        tokenHash: hashToken(token),
      });
      if (started === 'not_open') return reply.code(409).send({ error: 'not_open' });
      return payAnswer(appointmentId, token, { providerOrderId, amount: fee, currency: 'INR' });
    }
    if (!tokenOpens(prior, token)) return notFound(reply);
    const state = await bookingPaymentState(appointmentId);
    // Refunded in the Razorpay dashboard: this booking is closed; the page asks the patient to book again.
    if (prior.status === 'refunded' || state === 'refunded') return reply.code(409).send({ error: 'refunded' });
    if (prior.status === 'captured' || state === 'paid') return { status: 'paid' as const };

    // Ask the gateway about a waiting order before anything else: paid but never confirmed is confirmed, not charged
    // again. A lookup that fails makes no new order (the first one may be paid): 502, and the page offers "Book
    // without paying".
    let payments: OrderPayment[] | null = null;
    if (prior.status === 'created' || prior.status === 'failed') {
      try {
        payments = await fetchOrderPayments(prior.providerOrderId);
      } catch (err) {
        req.log.error({ consultationPayment: prior.id, err: safeError(err) }, 'consultation: order lookup failed');
        return reply.code(502).send({ error: 'payment_unavailable' });
      }
    }
    const captured = payments?.find((p) => p.status === 'captured');
    const decision = decidePay(prior, payments, fee, new Date());
    if (decision === 'confirm_prior') {
      const result = await confirmConsultationPayment(prior.providerOrderId, {
        providerPaymentId: captured?.id,
        amount: captured?.amount,
        currency: captured?.currency,
        log: req.log,
      });
      if (result === 'confirmed' || result === 'noop') return { status: 'paid' as const };
      req.log.error({ consultationPayment: prior.id, result }, 'consultation: earlier payment not confirmed');
      return reply.code(409).send({ error: 'mismatch' });
    }
    if (decision === 'reuse') return payAnswer(appointmentId, token, prior);

    let providerOrderId: string;
    try {
      providerOrderId = await createConsultationOrder(appointmentId, fee);
    } catch (err) {
      // The booking already exists; the page can still release it with its token.
      req.log.error({ err: safeError(err) }, 'consultation: Razorpay order not created');
      return reply.code(502).send({ error: 'payment_unavailable' });
    }
    await insertOrder(appointmentId, { providerOrderId, amount: fee, currency: 'INR', tokenHash: prior.tokenHash });
    return payAnswer(appointmentId, token, { providerOrderId, amount: fee, currency: 'INR' });
  });

  app.post('/v1/consultation/pay/verify', FOLLOW_UP_LIMIT, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const body = verifyBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    if (!razorpayConfigured) return reply.code(503).send({ error: 'payment_unavailable' });
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body.data;

    // The signature over order id and payment id is the proof; there is no token here.
    if (!verifyPaymentSignature(orderId, paymentId, signature)) {
      return reply.code(400).send({ error: 'invalid_signature' });
    }

    // The signature says nothing about capture, amount or currency: those come from the gateway.
    let gateway;
    try {
      gateway = await fetchPayment(paymentId);
    } catch (err) {
      req.log.error({ err: safeError(err) }, 'consultation: payment lookup failed');
      return reply.code(502).send({ error: 'payment_unavailable' });
    }
    if (gateway.order_id !== orderId) {
      // Order ids only: the signed one and the one Razorpay holds for this payment. No row is looked up for a log.
      req.log.error({ orderId, gatewayOrderId: gateway.order_id ?? null }, 'consultation: verify order id mismatch');
      return reply.code(409).send({ error: 'mismatch' });
    }
    // Authorized but not yet captured: the payment.captured webhook confirms it.
    if (gateway.status !== 'captured') return reply.code(409).send({ error: 'not_captured' });

    const result = await confirmConsultationPayment(orderId, {
      providerPaymentId: paymentId,
      amount: gateway.amount,
      currency: gateway.currency,
      log: req.log,
    });
    // A mismatch is logged inside, with the payment row id and the two amounts only.
    if (result === 'mismatch') return reply.code(409).send({ error: 'mismatch' });
    if (result === 'missing') return notFound(reply);
    return { ok: true };
  });

  app.post('/v1/consultation/pay/release', FOLLOW_UP_LIMIT, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const body = releaseBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const { appointmentId, token } = body.data;
    const row = await latestPayment(appointmentId);
    if (!tokenOpens(row, token)) return notFound(reply);
    await releaseBooking(appointmentId, req.log);
    return { ok: true };
  });

  // A chat booking's payment link: the details for the page's form. The answer is the booking's own data, for the
  // holder of its link only; never cached.
  app.post('/v1/consultation/link', FOLLOW_UP_LIMIT, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const body = linkBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const booking = await loadLinkBooking(body.data.appointmentId, body.data.token);
    if (!booking) return notFound(reply);
    if (isLinkExpired(booking.row.preferredDate, booking.state.payment, new Date())) {
      return reply.code(410).send({ error: 'expired' });
    }
    reply.header('cache-control', 'no-store');
    // The menu's thank-you for the page's done screen, from the step that saved the booking (none without a menu).
    const flow = booking.state.node ? await loadWhatsappBotFlow(req.log) : null;
    return linkAnswer(booking.row, booking.state, thanksTexts(flow, booking.state.node));
  });

  // Pay at the centre, from the website chat's button (no details) or the page's "pay at the clinic" (the form).
  app.post('/v1/consultation/link/clinic', FOLLOW_UP_LIMIT, async (req, reply) => {
    const conn = db;
    if (!conn) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const body = clinicBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const { appointmentId, token, details } = body.data;
    if (!payLinkTokenOpens(appointmentId, token, webChatSecret())) return notFound(reply);
    let input: ConsultationInput | undefined;
    if (details !== undefined) {
      const parsed = parseConsultation(details);
      if (parsed.kind === 'honeypot') return { ok: true };
      if (parsed.kind === 'invalid') return reply.code(400).send({ error: 'invalid', fields: parsed.fields });
      input = await withCustomer(req, parsed.data);
    }
    const result = await conn.transaction((tx) => choosePayAtCentre(tx, appointmentId, { input }));
    if (result === 'ignore') return notFound(reply);
    if (result === 'marked') void notifyConsultation(appointmentId, 'booking_received', req.log);
    // The chat says "pay at the centre" only when the booking is not already paid.
    return { ok: true, result };
  });

  // "How did you hear about us?", after the booking: the done screen, or the website chat after Pay at centre. The
  // first answer is kept; a booking whose source is known (WhatsApp asks it) is left as it is.
  app.post('/v1/consultation/heard', FOLLOW_UP_LIMIT, async (req, reply) => {
    const conn = db;
    if (!conn) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return notFound(reply);
    const body = parseHeard(req.body);
    if (!body) return reply.code(400).send({ error: 'invalid' });
    const { appointmentId, token, heard } = body;
    const opens =
      payLinkTokenOpens(appointmentId, token, webChatSecret()) || tokenOpens(await latestPayment(appointmentId), token);
    if (!opens) return notFound(reply);
    const a = schema.appointments;
    await conn
      .update(a)
      .set({ heardFrom: heard, updatedAt: new Date() })
      .where(and(eq(a.id, appointmentId), isNull(a.heardFrom)));
    return { ok: true };
  });
}

/** A Razorpay order for one booking at the given fee; the receipt and notes every consultation order carries. */
async function createConsultationOrder(appointmentId: string, fee: number): Promise<string> {
  const { providerOrderId } = await razorpay.createOrder({
    amount: fee,
    currency: 'INR',
    receipt: `CONSULT-${appointmentId.slice(0, 8)}`,
    notes: { consultationAppointmentId: appointmentId },
  });
  return providerOrderId;
}

function payAnswer(
  appointmentId: string,
  token: string,
  order: { providerOrderId: string; amount: number; currency: string },
) {
  return {
    status: 'pay' as const,
    appointmentId,
    token,
    orderId: order.providerOrderId,
    amount: order.amount,
    currency: order.currency,
    keyId: razorpayKeyId,
  };
}
