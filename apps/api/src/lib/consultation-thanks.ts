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
import { inHumanMode, thanksDue, withinReplyWindow } from './consultation-offer';
import { loadWhatsappBotFlow } from './whatsapp-bot/flow';
import { safeError } from './whatsapp-bot/inbound';
import { enqueueOutbox, type BotLog } from './whatsapp-bot/outbox';
import { messagesOf } from './whatsapp-bot/runner';

/**
 * Under the booking's row lock, inside the caller's transaction: the step whose messages are owed, now marked as
 * sent (`thanked`), or null when none is owed (not confirmed, already thanked, or saved before steps were recorded).
 */
export async function claimThanks(tx: DbTx, appointmentId: string): Promise<string | null> {
  const a = schema.appointments;
  const [row] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, appointmentId)).for('update');
  const state = stateOf(row?.answers);
  if (!row || !state?.node || !thanksDue(state)) return null;
  await tx.update(a).set({ answers: withState(row.answers, { ...state, thanked: true }) }).where(eq(a.id, appointmentId));
  return state.node;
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
      const node = await claimThanks(tx, appointmentId);
      const messages = node ? messagesOf(flow, node) : [];
      await enqueueOutbox(tx, waUserId, messages);
      return messages.length;
    });
    if (queued) log.info({ appointment: appointmentId, queued }, 'consultation: WhatsApp thank-you queued');
  } catch (err) {
    log.error({ appointment: appointmentId, err: safeError(err) }, 'consultation: WhatsApp thank-you not queued');
  }
}
