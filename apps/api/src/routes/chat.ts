import type { FastifyInstance } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { isFeatureEnabled } from '../lib/feature-flags';
import { loadWhatsappBotFlow } from '../lib/whatsapp-bot/flow';
import { isDuplicateSave, SAVE_DEDUPE_MS } from '../lib/whatsapp-bot/inbound';
import {
  openState,
  parseContact,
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
    if (!website) {
      for (const save of turn.saves) await saveWebBooking(save, now, req.log);
    }
    return { state: sealState(turn.state, secret), messages: turn.messages, reply: turn.reply };
  });
}

/** Insert a booking unless the same mobile saved an identical one from the chat in the last 10 minutes. */
async function saveWebBooking(save: WebSave, now: Date, log: { info: (o: object, m: string) => void }) {
  if (!db) return;
  const a = schema.appointments;
  const { contact, answers, ...draft } = save;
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
    return;
  }
  await db.insert(a).values({
    ...draft,
    source: 'chatbot',
    status: 'new',
    name: contact.name,
    phone: contact.phone,
    email: contact.email ?? null,
    answers,
  });
  log.info({ kind: draft.kind }, 'website chat: booking saved');
}
