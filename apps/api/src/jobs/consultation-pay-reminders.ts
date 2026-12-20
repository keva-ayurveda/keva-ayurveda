import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { schema } from '@store/db';
import { brand } from '../lib/brand';
import { isFeatureEnabled } from '../lib/feature-flags';
import { stateOf, withState } from '../lib/consultation';
import { offerFees } from '../lib/consultation-link';
import { isPhoneOptedOut } from '../lib/notifications';
import { normalizePhone } from '../lib/phone';
import {
  inHumanMode,
  offerMessages,
  payLinkToken,
  payLinkUrl,
  REMINDER_AFTER_MS,
  REMINDER_LAST_MS,
  reminderDue,
  reminderText,
} from '../lib/consultation-offer';
import { enqueueOutbox } from '../lib/whatsapp-bot/outbox';
import { webChatSecret } from '../lib/whatsapp-bot/web';
import { buildText } from '../lib/whatsapp-messages';
import { startLockedInterval } from './locked-interval';
import type { JobLogger } from './index';

/** Bookings looked at per run. */
const PER_RUN = 20;

/**
 * One WhatsApp reminder for a consultation offer nobody answered (consultation module, see CONSULTATION.md): every
 * 5 minutes, on one instance at a time. Idle unless `whatsapp_bot` is on and payment offers are (`offerFees`). A
 * booking still `offered`, made 2 to 22 hours ago, whose sender wrote within the last 23 hours, during clinic hours
 * and before its date has passed (`reminderDue`), is claimed under its row lock (`reminded: true`, so it is reminded
 * once) and gets the reminder plus the same two offer messages. Never while a person has the chat, and never to a
 * phone that sent STOP (or whose opt-out cannot be checked, or that has no phone to check). The customer's chat row is
 * locked first, then the booking (the order process.ts uses), so the queued messages cannot interleave with the bot's.
 * They are only queued here: the WhatsApp bot job sends queued replies every 5 seconds, in order.
 */
export function startConsultationPayReminders(log: JobLogger): void {
  startLockedInterval({
    name: 'jobs:consultation-pay-reminders',
    everyMs: 5 * 60_000,
    initialDelayMs: 60_000,
    log,
    work: async (tx) => {
      if (!(await isFeatureEnabled('whatsapp_bot').catch(() => false))) return null;
      const fees = await offerFees();
      if (!fees) return null;

      const now = new Date();
      const a = schema.appointments;
      const s = schema.waSessions;
      const rows = await tx
        .select({
          id: a.id,
          createdAt: a.createdAt,
          answers: a.answers,
          topic: a.topic,
          location: a.location,
          preferredDate: a.preferredDate,
          phone: a.phone,
          waUserId: a.waUserId,
          lastInboundAt: s.lastInboundAt,
        })
        .from(a)
        .innerJoin(s, eq(s.userId, a.waUserId))
        .where(
          and(
            eq(a.source, 'whatsapp'),
            sql`${a.answers} -> '_consultation' ->> 'payment' = 'offered'`,
            sql`(${a.answers} -> '_consultation' ->> 'reminded') is null`,
            lt(a.createdAt, new Date(now.getTime() - REMINDER_AFTER_MS)),
            gt(a.createdAt, new Date(now.getTime() - REMINDER_LAST_MS)),
          ),
        )
        .limit(PER_RUN);

      let reminded = 0;
      for (const r of rows) {
        const state = stateOf(r.answers);
        if (!state || !r.waUserId) continue;
        if (!reminderDue({ createdAt: r.createdAt, state, preferredDate: r.preferredDate }, r.lastInboundAt, now)) continue;
        // The chat first: enqueueOutbox numbers messages under its lock, and a person may have taken it over.
        const [chat] = await tx
          .select({ mode: s.mode, humanUntil: s.humanUntil, phone: s.phone })
          .from(s)
          .where(eq(s.userId, r.waUserId))
          .for('update');
        if (!chat || inHumanMode(chat, now)) continue;
        // STOP is recorded by the webhook, outside the bot. No phone to check, or a check that fails: no message.
        const phone = normalizePhone(chat.phone ?? r.phone);
        if (!phone || (await isPhoneOptedOut(phone).catch(() => true))) continue;
        // Claim under the row lock: a choice made meanwhile, or another run, wins.
        const [locked] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, r.id)).for('update');
        const current = stateOf(locked?.answers);
        if (!locked || !current || current.payment !== 'offered' || current.reminded) continue;
        await tx
          .update(a)
          .set({ answers: withState(locked.answers, { ...current, reminded: true }) })
          .where(eq(a.id, r.id));
        const booking = { location: r.location ?? '', preferredDate: r.preferredDate ?? '' };
        const url = payLinkUrl(brand.siteUrl, r.id, payLinkToken(r.id, webChatSecret()));
        await enqueueOutbox(tx, r.waUserId, [
          buildText(reminderText(booking)),
          ...offerMessages({ appointmentId: r.id, concern: r.topic ?? '', url, ...booking }, fees),
        ]);
        reminded += 1;
      }
      return reminded ? `Consultation payment reminders: ${reminded} queued` : null;
    },
  });
}
