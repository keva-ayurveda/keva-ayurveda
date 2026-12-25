import type { FastifyInstance } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { isFeatureEnabled } from '../lib/feature-flags';
import { captureAppointmentCreated } from '../lib/posthog';
import { alertStaff } from '../lib/staff-alert'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import { loadWhatsappBotFlow } from '../lib/whatsapp-bot/flow';
import { isDuplicateSave, SAVE_DEDUPE_MS } from '../lib/whatsapp-bot/inbound';
import { offeredAnswers, payLinkToken, type ChatOffer } from '../lib/consultation-offer';
import { offerFees } from '../lib/consultation-link';
import type { ConsultationFees } from '../lib/consultation';
import {
  openState,
  parseContact,
  releaseThanks,
  sealState,
  webChatBodySchema,
  webChatSecret,
  webChatTurn,
  type WebSave,
} from '../lib/whatsapp-bot/web';

/**
 * The website chat, driven by the WhatsApp menu (Keva-only; lib/whatsapp-bot/web.ts, brand/whatsapp/README.md).
 *
 * POST /v1/chat  { state?, input?: { text?, replyId? }, contact?: { name, phone, email? }, website? }
 *   → { state, messages, reply }
 *   No `state` starts the menu. `state` is the token the last answer returned; send it back as is.
 *   `contact` answers `reply.kind === 'contact'`: the held booking is saved (source 'chatbot') and the
 *   thank-you messages come back. 400 { error: 'invalid', fields } names refused contact fields.
 *   `website` is the honeypot: when filled the visitor gets the normal answer and nothing is saved.
 *   `offer` (consultation module, see CONSULTATION.md) comes with the turn that saved a consultation the menu
 *   offers payment for, while online payment is on: the booking's id, its payment link token, the two fees and
 *   `thanks`, the menu's thank-you for that booking. It is held out of `messages` and shown once the visitor chooses
 *   how to pay; a payable booking saved without an offer gets its thank-you in `messages` as usual.
 *   `ask` { appointmentId, token } comes with a booking saved without an offer whose menu asks "How did you hear
 *   about us?" after it: the chat asks it and sends the answer to POST /v1/consultation/heard.
 *
 * Behind the `appointments` feature flag, like the booking form (404 while it is off), and needs a stored
 * menu (404 { error: 'no_menu' } without one). The WhatsApp Cloud API itself is not needed.
 */
export async function chatRoutes(app: FastifyInstance) {
  // Every tap is a request, so the brake is looser than the booking form's; saves need a valid mobile.
  app.post('/v1/chat', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return reply.code(404).send({ error: 'not_found' });
    const flow = await loadWhatsappBotFlow(req.log);
    if (!flow) return reply.code(404).send({ error: 'no_menu' });

    const body = webChatBodySchema.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid', fields: ['body'] });
    const { state: token, input, contact: rawContact, website } = body.data;

    const now = new Date();
    const secret = webChatSecret();
    const prev = openState(token, secret, now);

    let contact;
    if (rawContact && prev?.pending) {
      const parsed = parseContact(rawContact);
      if (!parsed.ok) return reply.code(400).send({ error: 'invalid', fields: parsed.fields });
      contact = parsed.contact;
    }

    const turn = webChatTurn(flow, prev, input, contact, now);
    const saved: { save: WebSave; offer: ChatOffer | null }[] = [];
    // A booking saved with no offer whose menu asks "How did you hear about us?" after it: the chat asks it now.
    let ask: { appointmentId: string; token: string } | null = null;
    if (website) {
      // The honeypot saves nothing, so nothing waits for a choice: the thank-you shows as usual.
      for (const save of turn.saves) saved.push({ save, offer: null });
    } else {
      // Fees are read once, and only when a save may be paid for.
      const fees = turn.saves.some((s) => s.payment) ? await offerFees() : null;
      for (const save of turn.saves) {
        const { id, offer } = await saveWebBooking(save, fees, now, req.log);
        saved.push({ save, offer });
        if (id && !offer && save.ask) ask = { appointmentId: id, token: payLinkToken(id, secret) };
      }
    }
    const { messages, offer } = releaseThanks(turn.messages, saved);
    return {
      state: sealState(turn.state, secret),
      messages,
      reply: turn.reply,
      ...(offer ? { offer } : {}),
      ...(ask && !offer ? { ask } : {}),
    };
  });
}

/**
 * Insert a booking unless the same mobile saved an identical one from the chat in the last 10 minutes. A booking the
 * menu offers payment for, with `fees` known, is saved `offered` and its offer returned; otherwise null.
 */
async function saveWebBooking(
  save: WebSave,
  fees: ConsultationFees | null,
  now: Date,
  log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void },
): Promise<{ id: string | null; offer: ChatOffer | null }> {
  if (!db) return { id: null, offer: null };
  const a = schema.appointments;
  const { contact, answers, payment, ask: _ask, ...draft } = save;
  const recent = await db
    .select({
      kind: a.kind,
      preferredDate: a.preferredDate,
      location: a.location,
      topic: a.topic,
      heardFrom: a.heardFrom,
      createdAt: a.createdAt,
      answers: a.answers,
    })
    .from(a)
    .where(
      and(eq(a.phone, contact.phone), eq(a.source, 'chatbot'), gt(a.createdAt, new Date(now.getTime() - SAVE_DEDUPE_MS))),
    );
  if (isDuplicateSave(draft, recent, now, SAVE_DEDUPE_MS, answers)) {
    log.info({ kind: draft.kind }, 'website chat: repeated booking not saved again');
    return { id: null, offer: null };
  }
  const offered = payment && fees ? fees : null;
  const [row] = await db
    .insert(a)
    .values({
      ...draft,
      source: 'chatbot',
      status: 'new',
      name: contact.name,
      phone: contact.phone,
      email: contact.email ?? null,
      answers: offered ? offeredAnswers(answers, payment?.visitType, payment?.node, save.ask) : answers,
    })
    .returning({ id: a.id });
  log.info({ kind: draft.kind, offered: !!offered }, 'website chat: booking saved');
  if (row) {
    captureAppointmentCreated(
      { id: row.id, kind: draft.kind, source: 'chatbot', location: draft.location, preferredDate: draft.preferredDate },
      { payment: offered ? 'offered' : null, via: 'chat' },
    );
    // appointments (Keva-owned module, see APPOINTMENTS.md): email the staff about the new request
    void alertStaff(row.id, log);
  }
  if (!row || !offered) return { id: row?.id ?? null, offer: null };
  const offer: ChatOffer = {
    appointmentId: row.id,
    token: payLinkToken(row.id, webChatSecret()),
    clinicFee: offered.clinicFee,
    onlineFee: offered.onlineFee,
    location: draft.location ?? '',
    preferredDate: draft.preferredDate ?? '',
    concern: draft.topic ?? '',
  };
  return { id: row.id, offer };
}
