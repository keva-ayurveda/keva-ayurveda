import { sendDueYogaReminders } from '../lib/yoga-notify';
import type { BotLog } from '../lib/whatsapp-bot/outbox';
import { startLockedInterval } from './locked-interval';
import type { JobLogger } from './index';

/**
 * Yoga expiry reminders (Keva-owned; see YOGA.md rule 15), hourly, on one instance at a time. Each run sends the
 * email and WhatsApp reminder for active enrolments whose access ends 5, 4, 3, 2 or 1 India calendar days from today,
 * between 10:00 and 21:00 India time, at most 50 per run. Each is recorded on the enrolment before it is sent
 * (`notices`), so it goes once (lib/yoga-notify.ts).
 */
export function startYogaReminders(log: JobLogger, warnLog: BotLog): void {
  startLockedInterval({
    name: 'jobs:yoga-reminders',
    everyMs: 60 * 60_000,
    initialDelayMs: 2 * 60_000,
    log,
    work: (tx) => sendDueYogaReminders(tx, { warn: (o, m) => warnLog.warn(o, m) }),
  });
}
