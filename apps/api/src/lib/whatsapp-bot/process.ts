/**
 * Incoming WhatsApp messages for the menu bot (docs/plans/whatsapp-cloud-api.md, Phase 3).
 *
 * The webhook only records each message in `webhook_events` (deduplicated on the wamid) and
 * answers Meta; `processInbound` then runs after the reply:
 *   lock the customer's session → runner `step()` → queue replies in `wa_outbox` → apply effects
 *   (save a booking; hand the chat to a person) → mark the event processed, all in one transaction
 *   → send the first queued reply.
 * A run that fails leaves the event `received`; jobs/whatsapp-bot.ts retries it after 60 s, at
 * most MAX_INBOUND_ATTEMPTS times in all, then marks it `failed`.
 *
 * Attempts are tracked inside the event's `payload` (`attempts`, `claimedAt`, `error`): the
 * shared `webhook_events` table has no columns for them, and Razorpay's handler doesn't need any.
 *
 * Message text is never logged: customers write about their health.
 */
import { and, asc, eq, gt, lt, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { normalizePhone } from '../phone';
import { captureAppointmentCreated } from '../posthog';
import { alertStaff } from '../staff-alert'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import type { DbTx } from '../inventory';
import { loadWhatsappBotFlowOrThrow, type WhatsappBotFlow } from './flow';
import { messagesOf, step, type Answer, type BotSession } from './runner';
import {
  callbackAnswers,
  contactFor,
  draftFromSave,
  isDuplicateSave,
  maskId,
  safeError,
  SAVE_DEDUPE_MS,
  sessionKeyOf,
  toRunnerInput,
  type AppointmentDraft,
  type InboundContact,
  type InboundMessage,
} from './inbound';
import { enqueueOutbox, sendNextOutbox, type BotLog } from './outbox';
import { webChatSecret } from './web';
import { brand } from '../brand';
import { buildText, type WhatsAppMessageBody } from '../whatsapp-messages';
import type { ConsultationFees } from '../consultation';
import { loadConsultationFees } from '../consultation-payments';
import { choosePayAtCentre, offerFees } from '../consultation-link';
import { askAfterMessages, claimThanks, confirmedMessages, saveHeardTap } from '../consultation-thanks';
import {
  ALREADY_PAID_TEXT,
  appointmentIdFromReplyId,
  HEARD_THANKS_TEXT,
  heardFromReplyId,
  inHumanMode,
  offeredAnswers,
  offerMessages,
  payAtCentreText,
  payLinkToken,
  payLinkUrl,
} from '../consultation-offer';

export const WHATSAPP_PROVIDER = 'whatsapp';
export const MAX_INBOUND_ATTEMPTS = 3;
/** An event still `received` this long after it arrived (or after its last claim) is retried. */
export const INBOUND_RETRY_AFTER_MS = 60_000;
/** How long the bot stays quiet after a customer asks for a person. */
export const HUMAN_MODE_MS = 24 * 60 * 60_000;

interface StoredInbound {
  message: InboundMessage;
  contact?: InboundContact;
  attempts?: number;
  claimedAt?: string;
  error?: string;
}

const ev = schema.webhookEvents;

/**
 * Record one inbound message for the bot. Returns the event row id to process, or null when the
 * wamid was seen before (Meta redelivers) or the message has no id to deduplicate on.
 */
export async function recordInbound(
  message: InboundMessage,
  contacts: InboundContact[] | undefined,
): Promise<string | null> {
  if (!db || !message.id) return null;
  const contact = contactFor(message, contacts);
  const payload: StoredInbound = { message, ...(contact ? { contact } : {}) };
  const [row] = await db
    .insert(ev)
    .values({ provider: WHATSAPP_PROVIDER, eventId: message.id, type: message.type ?? 'message', payload, status: 'received' })
    .onConflictDoNothing()
    .returning({ id: ev.id });
  return row?.id ?? null;
}

/** SQL: the event is free to claim (never claimed, or its last claim is older than the retry delay). */
const claimable = sql`((${ev.payload}->>'claimedAt') is null or (${ev.payload}->>'claimedAt')::timestamptz < now() - ${sql.raw(`interval '${INBOUND_RETRY_AFTER_MS / 1000} seconds'`)})`;

/**
 * Process one recorded message. Safe to call more than once: only one caller can claim the event,
 * and a processed event is never run again.
 */
export async function processInbound(eventRowId: string, log: BotLog): Promise<void> {
  if (!db) return;
  const database = db;

  // Claim: count the attempt and stamp it, so a concurrent retry can't run it a second time.
  const [claimed] = await database
    .update(ev)
    .set({
      payload: sql`${ev.payload} || jsonb_build_object('attempts', coalesce((${ev.payload}->>'attempts')::int, 0) + 1, 'claimedAt', now())`,
    })
    .where(and(eq(ev.id, eventRowId), eq(ev.provider, WHATSAPP_PROVIDER), eq(ev.status, 'received'), claimable))
    .returning({ payload: ev.payload });
  if (!claimed) return;
  const stored = claimed.payload as StoredInbound;
  const attempts = Number(stored.attempts ?? 1);

  const markProcessed = (q: DbTx | typeof database) =>
    q.update(ev).set({ status: 'processed', processedAt: new Date() }).where(eq(ev.id, eventRowId));

  let result: { userId: string; queued: number; saved?: string[] } | null = null;
  try {
    // A database error throws into the catch below, so the event stays `received` for a retry.
    const flow = await loadWhatsappBotFlowOrThrow(log);
    if (!flow) {
      // No menu configured (or it is invalid): nothing to reply with.
      await markProcessed(database);
      return;
    }
    result = await database.transaction(async (tx) => {
      // Lock the event first and re-check it: a run that outlived the claim window may have been
      // re-claimed, and only the first to get here may process it. Same lock order (event, then
      // session) in every run, so two runs never deadlock.
      const [current] = await tx.select({ status: ev.status }).from(ev).where(eq(ev.id, eventRowId)).for('update');
      if (current?.status !== 'received') return null;
      const r = await handle(tx, flow, stored, log);
      await markProcessed(tx);
      return r;
    });
  } catch (err) {
    const error = safeError(err);
    const giveUp = attempts >= MAX_INBOUND_ATTEMPTS;
    await database
      .update(ev)
      .set({
        status: giveUp ? 'failed' : 'received',
        payload: sql`${ev.payload} || jsonb_build_object('error', ${error}::text)`,
      })
      // Never over a run that did finish it.
      .where(and(eq(ev.id, eventRowId), eq(ev.status, 'received')))
      .catch((e) => log.error({ event: eventRowId, err: safeError(e) }, 'whatsapp bot: could not record a failure'));
    log.error({ event: eventRowId, attempts, err: error, gaveUp: giveUp }, 'whatsapp bot: message not processed');
    return;
  }

  // appointments (Keva-owned module, see APPOINTMENTS.md): email the staff about each request saved, after the commit
  for (const id of result?.saved ?? []) void alertStaff(id, log);

  if (result?.queued) {
    await sendNextOutbox(result.userId, log).catch((err) =>
      log.warn({ user: maskId(result?.userId), err: safeError(err) }, 'whatsapp bot: reply left queued for the job'),
    );
  }
}

/** One message against the customer's locked session. Returns who to send to and how much was queued. */
async function handle(
  tx: DbTx,
  flow: WhatsappBotFlow,
  stored: StoredInbound,
  log: BotLog,
): Promise<{ userId: string; queued: number; saved?: string[] } | null> {
  const message = stored.message ?? {};
  const key = sessionKeyOf(message);
  if (!key) return null;
  const { userId } = key;
  const s = schema.waSessions;
  const now = new Date();

  const phone = normalizePhone(message.from);
  const name = stored.contact?.profile?.name?.trim().slice(0, 200) || null;
  const sentAtSec = Number(message.timestamp);
  const inboundAt = Number.isFinite(sentAtSec) && sentAtSec > 0 ? new Date(sentAtSec * 1000) : now;

  // Lock the session, creating it first if this is the customer's first message.
  await tx
    .insert(s)
    .values({ userId, userIdKind: key.kind, phone, name, node: null, answers: {}, lastInboundAt: inboundAt })
    .onConflictDoNothing();
  const [row] = await tx.select().from(s).where(eq(s.userId, userId)).for('update');
  if (!row) throw new Error('wa_session_missing');

  // Contact details and the 24-hour window. `updatedAt` is the runner's idle clock: left alone here.
  const lastInboundAt = row.lastInboundAt && row.lastInboundAt > inboundAt ? row.lastInboundAt : inboundAt;
  await tx
    .update(s)
    .set({ ...(phone ? { phone } : {}), ...(name ? { name } : {}), lastInboundAt })
    .where(eq(s.userId, userId));

  const mapped = toRunnerInput(message);
  if (mapped.kind === 'ignore') return null;

  // "Pay at centre" under a consultation offer (consultation module, see CONSULTATION.md): answered on its own, before
  // the menu, and even while a person has the chat, since it answers a button the bot sent. The menu does not move.
  // A tap that is not for one of this sender's chat bookings goes on to the runner as any other message.
  // "How did you hear about us?", asked after a booking: the same rules, its answer kept as the booking's source.
  const heardTap = mapped.kind === 'step' ? heardFromReplyId(mapped.input.replyId) : null;
  if (heardTap) {
    const heard = await saveHeardTap(tx, flow, heardTap, userId);
    if (heard !== 'ignore') {
      const replies = heard === 'saved' ? [buildText(HEARD_THANKS_TEXT)] : [];
      await enqueueOutbox(tx, userId, replies);
      log.info({ user: maskId(userId), heard }, 'whatsapp bot: heard about us');
      return { userId, queued: replies.length };
    }
  }

  const clinicFor = mapped.kind === 'step' ? appointmentIdFromReplyId(mapped.input.replyId) : null;
  if (clinicFor) {
    const choice = await choosePayAtCentre(tx, clinicFor, { waUserId: userId });
    if (choice !== 'ignore') {
      let text = ALREADY_PAID_TEXT;
      if (choice !== 'paid') {
        const [booking] = await tx
          .select({ location: schema.appointments.location, preferredDate: schema.appointments.preferredDate })
          .from(schema.appointments)
          .where(eq(schema.appointments.id, clinicFor));
        const fees = await loadConsultationFees().catch(() => null);
        text = payAtCentreText({ location: booking?.location ?? '', preferredDate: booking?.preferredDate ?? '' }, fees);
      }
      // The menu's thank-you, held back when the offer was made, then "How did you hear about us?": first time only.
      const owed = choice === 'marked' ? await claimThanks(tx, clinicFor) : null;
      const replies = [buildText(text), ...(owed ? confirmedMessages(flow, owed, clinicFor) : [])];
      await enqueueOutbox(tx, userId, replies);
      log.info({ user: maskId(userId), choice }, 'whatsapp bot: pay at centre');
      return { userId, queued: replies.length };
    }
  }

  if (inHumanMode(row, now)) {
    log.info({ user: maskId(userId) }, 'whatsapp bot: chat is with a person, bot stays quiet');
    return null;
  }

  const answers = (row.answers ?? {}) as Record<string, Answer>;
  const session: BotSession | null =
    mapped.kind === 'reset' || !row.node
      ? null
      : { node: row.node, answers, updatedAt: new Date(row.updatedAt) };
  const result = step(flow, session, mapped.kind === 'step' ? mapped.input : {}, now);
  const handoff = result.effects.some((e) => e.type === 'handoff');

  await tx
    .update(s)
    .set({
      node: result.session.node,
      answers: result.session.answers,
      updatedAt: result.session.updatedAt,
      mode: handoff ? 'human' : 'bot',
      humanUntil: handoff ? new Date(now.getTime() + HUMAN_MODE_MS) : null,
    })
    .where(eq(s.userId, userId));

  await enqueueOutbox(tx, userId, result.outgoing);

  const contact = { name: name ?? row.name, phone: phone ?? row.phone ?? (key.kind === 'phone' ? userId : null), waUserId: userId };
  // Fees for a payment offer, read once and only when a save may be paid for (undefined: not read yet).
  let fees: ConsultationFees | null | undefined;
  const offers: WhatsAppMessageBody[] = [];
  // The requests saved by this message, for the staff alert after the commit (appointments, Keva-owned module).
  const saved: string[] = [];
  for (const effect of result.effects) {
    if (effect.type === 'save') {
      if (effect.payment && fees === undefined) fees = await offerFees();
      const offered = effect.payment && fees ? fees : null;
      const draft = draftFromSave(effect);
      const stored = offered
        ? offeredAnswers(effect.answers, effect.payment?.visitType, effect.payment?.node, effect.ask)
        : effect.answers;
      const id = await saveAppointment(tx, draft, effect.answers, contact, now, log, stored);
      if (id) saved.push(id);
      if (id && offered) {
        const url = payLinkUrl(brand.siteUrl, id, payLinkToken(id, webChatSecret()));
        offers.push(
          ...offerMessages(
            { appointmentId: id, concern: draft.topic ?? '', location: draft.location ?? '', preferredDate: draft.preferredDate ?? '', url },
            offered,
          ),
        );
      } else {
        // No offer (fees unusable, or a repeat of a booking just saved): the held thank-you goes now, as before,
        // then "How did you hear about us?" for this booking.
        if (effect.payment) offers.push(...effect.payment.thanks);
        if (id) offers.push(...askAfterMessages(flow, effect.ask, id));
      }
    } else {
      const callback: AppointmentDraft = { kind: 'callback', preferredDate: null, location: null, topic: null, heardFrom: null };
      const id = await saveAppointment(tx, callback, callbackAnswers(session?.answers, result.session.answers), contact, now, log);
      if (id) saved.push(id);
    }
  }

  // After the menu's own messages, so the outbox sends them in that order. An offer's thank-you waits for the choice.
  if (offers.length) await enqueueOutbox(tx, userId, offers);
  return { userId, queued: result.outgoing.length + offers.length, saved };
}

/**
 * Insert a booking unless the same customer saved an identical one in the last 10 minutes. `answers` is what the
 * repeat check compares; `stored` (default `answers`) is what is saved. Returns the new id, or null for a repeat.
 */
async function saveAppointment(
  tx: DbTx,
  draft: AppointmentDraft,
  answers: Record<string, Answer>,
  who: { name: string | null; phone: string | null; waUserId: string },
  now: Date,
  log: BotLog,
  stored: Record<string, unknown> = answers,
): Promise<string | null> {
  const a = schema.appointments;
  const recent = await tx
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
    .where(and(eq(a.waUserId, who.waUserId), gt(a.createdAt, new Date(now.getTime() - SAVE_DEDUPE_MS))));
  if (isDuplicateSave(draft, recent, now, SAVE_DEDUPE_MS, answers)) {
    log.info({ user: maskId(who.waUserId), kind: draft.kind }, 'whatsapp bot: repeated booking not saved again');
    return null;
  }
  const [row] = await tx
    .insert(a)
    .values({ ...draft, source: 'whatsapp', ...who, answers: stored })
    .returning({ id: a.id });
  log.info({ user: maskId(who.waUserId), kind: draft.kind }, 'whatsapp bot: booking saved');
  if (row) {
    captureAppointmentCreated(
      { id: row.id, kind: draft.kind, source: 'whatsapp', location: draft.location, preferredDate: draft.preferredDate },
      { via: 'whatsapp_bot' },
    );
  }
  return row?.id ?? null;
}

/**
 * Retry events the webhook recorded but nobody finished (a crash, a deploy, a failed attempt):
 * still `received` 60 s after arriving and after their last claim. Events out of attempts are
 * marked `failed`. Returns counts for the job's log line.
 */
export async function retryStuckInbound(tx: DbTx, log: BotLog): Promise<{ retried: number; gaveUp: number }> {
  const attempts = sql<number>`coalesce((${ev.payload}->>'attempts')::int, 0)`;
  const rows = await tx
    .select({ id: ev.id, attempts })
    .from(ev)
    .where(
      and(
        eq(ev.provider, WHATSAPP_PROVIDER),
        eq(ev.status, 'received'),
        lt(ev.createdAt, new Date(Date.now() - INBOUND_RETRY_AFTER_MS)),
        claimable,
      ),
    )
    .orderBy(asc(ev.createdAt))
    .limit(20);

  let retried = 0;
  let gaveUp = 0;
  for (const row of rows) {
    if (Number(row.attempts) >= MAX_INBOUND_ATTEMPTS) {
      await tx.update(ev).set({ status: 'failed' }).where(and(eq(ev.id, row.id), eq(ev.status, 'received')));
      gaveUp += 1;
      continue;
    }
    // In order, one at a time: two messages from one customer must reach the runner in sequence.
    await processInbound(row.id, log);
    retried += 1;
  }
  return { retried, gaveUp };
}
