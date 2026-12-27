import type { FastifyInstance } from 'fastify';
import { startReservationExpiry } from './reservations';
import { startBatchExpiry } from './batch-expiry';
import { startPaymentReconciliation } from './reconcile-payments';
import { startWhatsappBotJob } from './whatsapp-bot';
import { startAppointmentReminders } from './appointment-reminders';
import { startYogaAurevaRetry } from './yoga-aureva'; // yoga (client module, see YOGA.md)
import { startYogaCourseSync } from './yoga-course-sync'; // yoga (client module, see YOGA.md)
import { startYogaReminders } from './yoga-reminders'; // yoga (client module, see YOGA.md)
import { startConsultationPayReminders } from './consultation-pay-reminders'; // consultation (client module, see CONSULTATION.md)

/**
 * Background jobs started with the API process. Each job must be idempotent and safe to run on
 * more than one instance at once: take a Postgres advisory lock (pg_try_advisory_lock) or row
 * locks, never in-memory state. Each is a no-op when the database is not configured.
 */
export function startJobs(app: FastifyInstance): void {
  const log = { info: (msg: string) => app.log.info(msg), error: (err: unknown) => app.log.error(err) };
  startReservationExpiry(log); // BR-03: release stock held by checkouts left unpaid
  startBatchExpiry(log); // expired lots → unavailable
  startPaymentReconciliation(log); // BRF-06: nightly gateway vs database check
  startWhatsappBotJob(log, app.log); // outbox ordering fallback + stuck inbound retries (flag whatsapp_bot)
  startAppointmentReminders(log, app.log); // WhatsApp reminders before confirmed appointments (setting whatsapp_reminders)
  startYogaAurevaRetry(log); // yoga (client module, see YOGA.md)
  startYogaCourseSync(log); // yoga (client module, see YOGA.md): follow Aureva's course list
  startYogaReminders(log, app.log); // yoga (client module, see YOGA.md): access-ending reminders, last 5 days
  startConsultationPayReminders(log); // consultation (client module, see CONSULTATION.md)
}

export interface JobLogger {
  info: (msg: string) => void;
  error: (err: unknown) => void;
}
