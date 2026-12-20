/*
 * The menu's thank-you after a chat booking is confirmed (consultation module, see CONSULTATION.md).
 *
 * A consultation the WhatsApp menu offers payment for holds back the messages of the step that saved it (the
 * thank-you, runner.ts) and stores that step's name in its state. They follow once the booking is confirmed, once:
 * the bot queues them itself after a "Pay at centre" tap (process.ts, with `claimThanks`), and `queueBotThanks` queues
 * them when the booking is confirmed anywhere else (paid online, or "pay at the clinic" on the page its link opens).
 * The website chat and the booking page show the same messages themselves (routes/chat.ts, routes/consultation.ts).
 */

import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { DbTx } from './inventory';
import { isFeatureEnabled } from './feature-flags';
import { isPhoneOptedOut } from './notifications';
import { normalizePhone } from './phone';
import { stateOf, withState } from './consultation';
import { heardQuestion, inHumanMode, thanksDue, withinReplyWindow } from './consultation-offer';
import { loadWhatsappBotFlow, type WhatsappBotFlow } from './whatsapp-bot/flow';
import type { WhatsAppMessageBody } from './whatsapp-messages';
import { safeError } from './whatsapp-bot/inbound';
import { enqueueOutbox, type BotLog } from './whatsapp-bot/outbox';
import { messagesOf } from './whatsapp-bot/runner';

/** What a confirmed chat booking is owed: the saving step's messages, then the question asked after the booking. */
export interface OwedThanks {
  node: string;
  ask?: string;
}

/**
 * Under the booking's row lock, inside the caller's transaction: what is owed, now marked as sent (`thanked`), or
 * null when nothing is (not confirmed, already thanked, or saved before steps were recorded).
 */
export async function claimThanks(tx: DbTx, appointmentId: string): Promise<OwedThanks | null> {
  const a = schema.appointments;
  const [row] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, appointmentId)).for('update');
  const state = stateOf(row?.answers);
  if (!row || !state?.node || !thanksDue(state)) return null;
  await tx.update(a).set({ answers: withState(row.answers, { ...state, thanked: true }) }).where(eq(a.id, appointmentId));
  return { node: state.node, ...(state.ask ? { ask: state.ask } : {}) };
}

/**
 * The messages for a booking once it is confirmed: the menu's thank-you, then "How did you hear about us?" (when the
 * save named one) as a list that answers for this booking. Nothing for steps the menu no longer has.
 */
export function confirmedMessages(flow: WhatsappBotFlow, owed: OwedThanks, appointmentId: string): WhatsAppMessageBody[] {
  return [...messagesOf(flow, owed.node), ...askAfterMessages(flow, owed.ask, appointmentId)];
}

/** "How did you hear about us?" for one booking, or nothing when there is no such question. */
export function askAfterMessages(flow: WhatsappBotFlow, ask: string | undefined, appointmentId: string): WhatsAppMessageBody[] {
  const prompt = ask ? flow.nodes[ask]?.prompt : undefined;
  return prompt?.options.length ? [heardQuestion(prompt, appointmentId)] : [];
}

/**
 * An answer to an after-booking question, tapped on WhatsApp: kept as the booking's source when the booking is this
 * sender's and has none yet. `saved`, `already` (a source was there), or `ignore` (not this sender's booking, or an
 * option no after-booking question has). Inside the caller's transaction.
 */
export async function saveHeardTap(
  tx: DbTx,
  flow: WhatsappBotFlow,
  tap: { appointmentId: string; optionId: string },
  waUserId: string,
): Promise<'saved' | 'already' | 'ignore'> {
  const title = Object.values(flow.nodes)
    .filter((n) => n.askAfterBooking)
    .flatMap((n) => n.prompt?.options ?? [])
    .find((o) => o.id === tap.optionId)?.title;
  if (!title) return 'ignore';
  const a = schema.appointments;
  const [row] = await tx
    .select({ waUserId: a.waUserId, heardFrom: a.heardFrom })
    .from(a)
    .where(eq(a.id, tap.appointmentId))
    .for('update');
  if (!row || row.waUserId !== waUserId) return 'ignore';
  if (row.heardFrom) return 'already';
  await tx.update(a).set({ heardFrom: title, updatedAt: new Date() }).where(eq(a.id, tap.appointmentId));
  return 'saved';
}

/**
 * A WhatsApp chat booking confirmed outside the chat: its thank-you is queued for the bot to send in that chat. Only
 * while the bot is on, a free-form message is still allowed (23 hours after the customer last wrote), no person has
 * the chat, and the phone has not sent STOP (a check that fails counts as STOP). The chat row is locked first, then
 * the booking (the order process.ts uses), so the queued messages cannot interleave with the bot's. Call after the
 * confirmation's own commit, not awaited. Never throws.
 */
export async function queueBotThanks(appointmentId: string, log: BotLog): Promise<void> {
  const conn = db;
  if (!conn) return;
  try {
    const a = schema.appointments;
    const [row] = await conn
      .select({ source: a.source, waUserId: a.waUserId, phone: a.phone, answers: a.answers })
      .from(a)
      .where(eq(a.id, appointmentId))
      .limit(1);
    const waUserId = row?.waUserId;
    if (!row || row.source !== 'whatsapp' || !waUserId || !thanksDue(stateOf(row.answers))) return;
    if (!(await isFeatureEnabled('whatsapp_bot'))) return;
    const flow = await loadWhatsappBotFlow(log);
    if (!flow) return;

    const queued = await conn.transaction(async (tx) => {
      const now = new Date();
      const s = schema.waSessions;
      const [chat] = await tx
        .select({ mode: s.mode, humanUntil: s.humanUntil, phone: s.phone, lastInboundAt: s.lastInboundAt })
        .from(s)
        .where(eq(s.userId, waUserId))
        .for('update');
      if (!chat || inHumanMode(chat, now) || !withinReplyWindow(chat.lastInboundAt, now)) return 0;
      const phone = normalizePhone(chat.phone ?? row.phone);
      if (!phone || (await isPhoneOptedOut(phone).catch(() => true))) return 0;
      const owed = await claimThanks(tx, appointmentId);
      const messages = owed ? confirmedMessages(flow, owed, appointmentId) : [];
      await enqueueOutbox(tx, waUserId, messages);
      return messages.length;
    });
    if (queued) log.info({ appointment: appointmentId, queued }, 'consultation: WhatsApp thank-you queued');
  } catch (err) {
    log.error({ appointment: appointmentId, err: safeError(err) }, 'consultation: WhatsApp thank-you not queued');
  }
}
