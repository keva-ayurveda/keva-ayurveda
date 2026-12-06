import { eq } from 'drizzle-orm';
import { schema } from '@store/db';
import { isFeatureEnabled } from '../lib/feature-flags';
import { maskId, safeError } from '../lib/whatsapp-bot/inbound';
import { sendNextOutbox, type BotLog } from '../lib/whatsapp-bot/outbox';
import { retryStuckInbound } from '../lib/whatsapp-bot/process';
import { startLockedInterval } from './locked-interval';
import type { JobLogger } from './index';

/** Customers whose queued replies are looked at per run. */
const OUTBOX_USERS_PER_RUN = 50;

/**
 * WhatsApp bot upkeep, every 5 s, on one instance at a time. Does nothing while the `whatsapp_bot`
 * flag is off.
 * - Outbox: a reply sent more than 8 s ago without a delivery receipt counts as delivered for
 *   ordering, so the customer's next queued reply goes (pickNextOutboxRow decides). This also
 *   sends rows a crashed process left queued.
 * - Stuck messages: an inbound event still `received` after 60 s is processed again, at most
 *   3 attempts in all, then marked `failed` (lib/whatsapp-bot/process.ts).
 */
export function startWhatsappBotJob(log: JobLogger, botLog: BotLog): void {
  startLockedInterval({
    name: 'jobs:whatsapp-bot',
    everyMs: 5_000,
    initialDelayMs: 15_000,
    log,
    work: async (tx) => {
      if (!(await isFeatureEnabled('whatsapp_bot').catch(() => false))) return null;

      const t = schema.waOutbox;
      const users = await tx
        .selectDistinct({ userId: t.userId })
        .from(t)
        .where(eq(t.status, 'queued'))
        .limit(OUTBOX_USERS_PER_RUN);
      let sent = 0;
      for (const { userId } of users) {
        sent += await sendNextOutbox(userId, botLog).catch((err) => {
          // Class and code only: a raw database error can quote the values it was given.
          botLog.error({ user: maskId(userId), err: safeError(err) }, 'whatsapp bot: outbox send failed');
          return 0;
        });
      }

      const { retried, gaveUp } = await retryStuckInbound(tx, botLog);
      if (!sent && !retried && !gaveUp) return null;
      return `WhatsApp bot: ${sent} queued repl(ies) sent, ${retried} message(s) retried, ${gaveUp} given up`;
    },
  });
}
