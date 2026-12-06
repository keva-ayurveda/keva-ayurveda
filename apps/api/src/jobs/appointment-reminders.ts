import { sendDueAppointmentReminders } from '../lib/appointment-notify';
import type { BotLog } from '../lib/whatsapp-bot/outbox';
import { startLockedInterval } from './locked-interval';
import type { JobLogger } from './index';

/**
 * Appointment reminders, every 10 minutes, on one instance at a time (Phase 5 item 6).
 *
 * Does nothing until the store turns reminders on (settings key `whatsapp_reminders`, off by
 * default) and WhatsApp is configured. Each run sends the `appointment_reminder` template for
 * confirmed appointments that are now at most h hours away and more than h − 1 hours away, for
 * each h in `hoursBefore`, at most 50 per run. An appointment confirmed inside that hour gets its
 * reminder on the next run; one confirmed less than h − 1 hours ahead gets none for that h. A reminder is logged under
 * `reminder:<h>:<confirmedFor>` before it is sent, so it goes once; a rescheduled appointment
 * gets a fresh one, and a cancelled one gets none (lib/appointment-notify.ts).
 */
export function startAppointmentReminders(log: JobLogger, botLog: BotLog): void {
  startLockedInterval({
    name: 'jobs:appointment-reminders',
    everyMs: 10 * 60_000,
    initialDelayMs: 60_000,
    log,
    work: (tx) => sendDueAppointmentReminders(tx, botLog),
  });
}
