/**
 * Telling a customer about their appointment on WhatsApp: the confirmation staff trigger from the
 * admin, and the reminders the job sends before it (docs/plans/whatsapp-cloud-api.md, Phase 4
 * item 2 and Phase 5 item 6). The reminders also go by email, to the booking's address
 * (appointments, Keva-owned module, see APPOINTMENTS.md; added 28 Dec 2026).
 *
 * Never throws: a messaging problem must not fail the admin's PATCH or the job. Every attempt,
 * sent or not, is logged in the appointment's `answers._notifications` (lib/appointments.ts).
 * Message text and phone numbers are never logged to the console.
 */
import { and, asc, desc, eq, gt, isNotNull, lte } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { brand } from './brand';
import { emailConfigured, sendEmail } from './email';
import { appointmentReminderEmail } from './emails/appointment-reminder'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import { clean, isPhoneOptedOut } from './notifications';
import { normalizePhone } from './phone';
import {
  WhatsAppError,
  isAllowedRecipient,
  sendTemplate,
  whatsappConfigured,
  whatsappTestModeActive,
} from './whatsapp';
import { buildText } from './whatsapp-messages';
import { loadWhatsappBotFlow } from './whatsapp-bot/flow';
import { enqueueOutbox, sendNextOutbox, type BotLog } from './whatsapp-bot/outbox';
import { isFeatureEnabled } from './feature-flags';
import { maskId, safeError } from './whatsapp-bot/inbound';
import {
  APPOINTMENT_TEMPLATES,
  confirmationKey,
  decideConfirmChannel,
  dueReminders,
  fillConfirmationText,
  formatWhen,
  loadWhatsappReminders,
  notificationsOf,
  reminderWindow,
  withNotification,
  type AppointmentNotificationEntry,
  type ReminderChannel,
  type ConfirmSkipReason,
} from './appointments';
import type { DbTx } from './inventory';

/** One template send may take at most this long (an admin is waiting on the confirm). */
const SEND_TIMEOUT_MS = 10_000;

type AppointmentRow = typeof schema.appointments.$inferSelect;

export interface ConfirmNotifyResult {
  notified: boolean;
  channel?: 'session' | 'template';
  reason?: ConfirmSkipReason | 'send_failed' | 'opt_out_check_failed' | 'database_not_configured';
}

function sendErrorCode(err: unknown): string {
  if (err instanceof WhatsAppError) return err.code;
  return safeError(err);
}

/** Append (or replace by key) one `_notifications` entry. Best effort: a failure is logged, never thrown. */
export async function recordAppointmentNotification(
  appointmentId: string,
  entry: AppointmentNotificationEntry,
  log: BotLog,
): Promise<void> {
  if (!db) return;
  const a = schema.appointments;
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ answers: a.answers }).from(a).where(eq(a.id, appointmentId)).for('update');
      if (!row) return;
      await tx.update(a).set({ answers: withNotification(row.answers, entry) }).where(eq(a.id, appointmentId));
    });
  } catch (err) {
    log.warn({ appointment: appointmentId, err: safeError(err) }, 'appointment: notification not logged');
  }
}

/** The customer's bot session: by their WhatsApp id, else the newest one on their phone. */
async function findSession(appt: Pick<AppointmentRow, 'waUserId'>, phone: string | null) {
  if (!db) return null;
  const s = schema.waSessions;
  const cols = { userId: s.userId, phone: s.phone, lastInboundAt: s.lastInboundAt };
  if (appt.waUserId) {
    const [row] = await db.select(cols).from(s).where(eq(s.userId, appt.waUserId)).limit(1);
    if (row) return row;
  }
  if (!phone) return null;
  const [row] = await db
    .select(cols)
    .from(s)
    .where(and(eq(s.phone, phone), isNotNull(s.lastInboundAt)))
    .orderBy(desc(s.lastInboundAt))
    .limit(1);
  return row ?? null;
}

/**
 * Tell the customer their appointment is confirmed for `appt.confirmedFor`:
 * - inside the 24 h window, the flow's `confirmation.text` through the bot outbox;
 * - otherwise the `appointment_confirmed` template (location, date-time) to their phone;
 * - or nothing, with a reason the admin turns into "Call the customer".
 * Logs the attempt in `answers._notifications`. Never throws.
 */
export async function notifyAppointmentConfirmed(appt: AppointmentRow, log: BotLog): Promise<ConfirmNotifyResult> {
  if (!appt.confirmedFor) return { notified: false };
  const confirmedFor = appt.confirmedFor;
  const key = confirmationKey(confirmedFor);
  const record = (entry: Omit<AppointmentNotificationEntry, 'key' | 'kind' | 'at'>) =>
    recordAppointmentNotification(appt.id, { key, kind: 'confirmation', at: new Date().toISOString(), ...entry }, log);

  try {
    if (!db) return { notified: false, reason: 'database_not_configured' };
    const now = new Date();
    const session = await findSession(appt, normalizePhone(appt.phone));
    const phone = normalizePhone(appt.phone) ?? normalizePhone(session?.phone);

    let optedOut = false;
    if (phone) {
      try {
        optedOut = await isPhoneOptedOut(phone);
      } catch (err) {
        // Never message a phone whose opt-out we could not check.
        log.warn({ appointment: appt.id, err: safeError(err) }, 'appointment: opt-out check failed');
        await record({ channel: 'none', outcome: 'failed', reason: 'opt_out_check_failed' });
        return { notified: false, reason: 'opt_out_check_failed' };
      }
    }

    // The session path relies on the outbox job, which only runs while the bot is on; otherwise use the template.
    const botOn = await isFeatureEnabled('whatsapp_bot').catch(() => false);
    const flow = botOn ? await loadWhatsappBotFlow(log) : null;
    const decision = decideConfirmChannel({
      configured: whatsappConfigured,
      lastInboundAt: session?.lastInboundAt ?? null,
      now,
      hasPhone: !!phone,
      optedOut,
      allowed: phone ? isAllowedRecipient(phone) : !whatsappTestModeActive,
      hasSessionText: !!flow,
    });
    const when = formatWhen(confirmedFor);

    if (decision.channel === 'none') {
      await record({ channel: 'none', outcome: 'skipped', reason: decision.reason });
      return { notified: false, reason: decision.reason };
    }

    if (decision.channel === 'session' && session && flow) {
      const text = fillConfirmationText(flow.confirmation.text, { location: appt.location, when });
      const [outboxId] = await db.transaction(async (tx) => {
        // Under the session row lock, like every other outbox write (lib/whatsapp-bot/outbox.ts).
        await tx.select({ userId: schema.waSessions.userId }).from(schema.waSessions).where(eq(schema.waSessions.userId, session.userId)).for('update');
        return enqueueOutbox(tx, session.userId, [buildText(text)]);
      });
      await sendNextOutbox(session.userId, log).catch((err) =>
        log.warn({ user: maskId(session.userId), err: safeError(err) }, 'appointment: confirmation left queued for the job'),
      );
      // Logged as queued; the admin reads Sent / Delivered / Failed from this outbox row (withOutboxOutcomes).
      await record({ channel: 'session', outcome: 'queued', ...(outboxId ? { outboxId } : {}) });
      return { notified: true, channel: 'session' };
    }

    if (!phone) {
      await record({ channel: 'none', outcome: 'skipped', reason: 'no_phone' });
      return { notified: false, reason: 'no_phone' };
    }
    // Template: the store may name its own in the flow; otherwise the engine's documented one.
    const template = flow?.confirmation.template ?? APPOINTMENT_TEMPLATES.confirmed;
    try {
      const sent = await sendTemplate({
        to: phone,
        template: template.name,
        languageCode: template.language,
        bodyParams: [clean(appt.location || brand.name), clean(when)],
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      await record({ channel: 'template', outcome: 'sent', messageId: sent.messageId });
      return { notified: true, channel: 'template' };
    } catch (err) {
      const code = sendErrorCode(err);
      log.warn({ appointment: appt.id, err: code }, 'appointment: confirmation template not sent');
      await record({ channel: 'template', outcome: 'failed', reason: code });
      return { notified: false, reason: 'send_failed' };
    }
  } catch (err) {
    log.error({ appointment: appt.id, err: safeError(err) }, 'appointment: confirmation not sent');
    return { notified: false, reason: 'send_failed' };
  }
}

// ---- Reminders (jobs/appointment-reminders.ts) ----

/** Reminder sends per job run. */
export const REMINDERS_PER_RUN = 50;
/** Rows looked at per window per run; some are already reminded, so more than are sent. */
const REMINDER_ROWS_PER_RUN = 200;

type ClaimOutcome =
  | { send: false; reason?: string }
  | { send: true; to: string; name: string | null; location: string | null; confirmedFor: Date };

/**
 * Claim one reminder on one channel: lock the row, check it is still confirmed for the same time and not yet
 * reminded under `key`, then log `sending` (or `skipped` with a reason) and commit before anything is sent.
 * A crash after the claim loses at most one reminder; it never sends one twice. The email channel is
 * appointments, Keva-owned module, see APPOINTMENTS.md (28 Dec 2026).
 */
async function claimReminder(
  id: string,
  key: string,
  confirmedFor: Date,
  channel: ReminderChannel,
  log: BotLog,
): Promise<ClaimOutcome> {
  if (!db) return { send: false };
  const a = schema.appointments;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: a.status,
        confirmedFor: a.confirmedFor,
        phone: a.phone,
        email: a.email,
        name: a.name,
        location: a.location,
        answers: a.answers,
      })
      .from(a)
      .where(eq(a.id, id))
      .for('update');
    // Cancelled, completed or rescheduled since the job read it: this reminder is no longer due.
    if (!row || row.status !== 'confirmed' || row.confirmedFor?.getTime() !== confirmedFor.getTime()) return { send: false };
    if (notificationsOf(row.answers).some((e) => e.key === key)) return { send: false };

    let to: string | null = null;
    let reason: string | null = null;
    if (channel === 'email') {
      to = row.email?.trim() || null;
      if (!to) reason = 'no_email';
    } else {
      to = normalizePhone(row.phone);
      if (!to) reason = 'no_phone';
      else {
        try {
          if (await isPhoneOptedOut(to)) reason = 'opted_out';
        } catch (err) {
          log.warn({ appointment: id, err: safeError(err) }, 'appointment reminder: opt-out check failed');
          return { send: false }; // not logged, so the next run checks again
        }
        if (!reason && !isAllowedRecipient(to)) reason = 'not_allowlisted';
      }
    }

    const entry: AppointmentNotificationEntry = {
      key,
      kind: 'reminder',
      channel: reason ? 'none' : channel === 'email' ? 'email' : 'template',
      outcome: reason ? 'skipped' : 'sending',
      ...(reason ? { reason } : {}),
      at: new Date().toISOString(),
    };
    await tx.update(a).set({ answers: withNotification(row.answers, entry) }).where(eq(a.id, id));
    return reason ? { send: false, reason } : { send: true, to: to!, name: row.name, location: row.location, confirmedFor };
  });
}

/** Send one claimed reminder on its channel. Returns the outcome to record. Never throws. */
async function deliverReminder(
  channel: ReminderChannel,
  claim: Extract<ClaimOutcome, { send: true }>,
  appointmentId: string,
  log: BotLog,
): Promise<{ outcome: 'sent' | 'failed'; reason?: string; messageId?: string }> {
  const location = claim.location || brand.name;
  if (channel === 'email') {
    // No logger: sendEmail's log lines print the address.
    const mail = appointmentReminderEmail({ name: claim.name, location, when: formatWhen(claim.confirmedFor) });
    const result = await sendEmail({ to: claim.to, ...mail }).catch(() => ({ sent: false, reason: 'provider_error' }));
    if (result.sent) return { outcome: 'sent' };
    const reason = /^(not_configured|http_\d{3})$/.test(result.reason ?? '') ? result.reason! : 'provider_error';
    log.warn({ appointment: appointmentId, err: reason }, 'appointment reminder: email not sent');
    return { outcome: 'failed', reason };
  }
  try {
    const result = await sendTemplate({
      to: claim.to,
      template: APPOINTMENT_TEMPLATES.reminder.name,
      languageCode: APPOINTMENT_TEMPLATES.reminder.language,
      bodyParams: [clean(location), clean(formatWhen(claim.confirmedFor))],
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return { outcome: 'sent', messageId: result.messageId };
  } catch (err) {
    const code = sendErrorCode(err);
    log.warn({ appointment: appointmentId, err: code }, 'appointment reminder: template not sent');
    return { outcome: 'failed', reason: code };
  }
}

/** The reminder channels that can send now: WhatsApp when it is set up, email when it is set up. */
export function reminderChannels(configured: { whatsapp: boolean; email: boolean }): ReminderChannel[] {
  return [...(configured.whatsapp ? (['whatsapp'] as const) : []), ...(configured.email ? (['email'] as const) : [])];
}

/**
 * Send the reminders due now, by WhatsApp and by email, the hours before set in `whatsapp_reminders`. Called by the
 * job inside its advisory-locked transaction (`tx` reads the candidates); each reminder is claimed and logged in its
 * own short transaction. Returns a line for the job log, or null when there was nothing to do.
 */
export async function sendDueAppointmentReminders(tx: DbTx, log: BotLog, now = new Date()): Promise<string | null> {
  const channels = reminderChannels({ whatsapp: whatsappConfigured, email: emailConfigured });
  if (!db || !channels.length) return null;
  const settings = await loadWhatsappReminders();
  if (!settings.enabled) return null;

  const a = schema.appointments;
  let attempts = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  // One query per window (now+h−1h, now+h], so a crowded short window can't crowd out a longer one.
  for (const hours of settings.hoursBefore) {
    if (attempts >= REMINDERS_PER_RUN) break;
    const { from, to } = reminderWindow(now, hours);
    const rows = await tx
      .select({ id: a.id, confirmedFor: a.confirmedFor, answers: a.answers })
      .from(a)
      .where(and(eq(a.status, 'confirmed'), gt(a.confirmedFor, from), lte(a.confirmedFor, to)))
      .orderBy(asc(a.confirmedFor))
      .limit(REMINDER_ROWS_PER_RUN);

    for (const row of rows) {
      if (attempts >= REMINDERS_PER_RUN) break;
      if (!row.confirmedFor) continue;
      const logged = new Set(notificationsOf(row.answers).map((e) => e.key));
      for (const channel of channels) {
        for (const due of dueReminders(row.confirmedFor, now, [hours], logged, channel)) {
          attempts += 1;
          const claim = await claimReminder(row.id, due.key, row.confirmedFor, channel, log).catch((err) => {
            log.warn({ appointment: row.id, err: safeError(err) }, 'appointment reminder: claim failed');
            return { send: false } as ClaimOutcome;
          });
          if (!claim.send) {
            if (claim.reason) skipped += 1;
            continue;
          }
          const result = await deliverReminder(channel, claim, row.id, log);
          await recordAppointmentNotification(
            row.id,
            {
              key: due.key,
              kind: 'reminder',
              channel: channel === 'email' ? 'email' : 'template',
              at: new Date().toISOString(),
              ...result,
            },
            log,
          );
          if (result.outcome === 'sent') sent += 1;
          else failed += 1;
        }
      }
    }
  }

  if (!sent && !skipped && !failed) return null;
  return `Appointment reminders: ${sent} sent, ${skipped} skipped, ${failed} failed`;
}
