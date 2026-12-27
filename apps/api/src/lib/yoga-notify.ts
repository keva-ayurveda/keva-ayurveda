/**
 * Yoga messages to the learner (Keva-owned; see YOGA.md rule 15), added 28 Dec 2026:
 *
 * - After a payment: the `yoga_payment_received` WhatsApp template, next to the receipt email
 *   (lib/emails/yoga-enrolment.ts). Its button (a fixed link) opens Aureva's sign-in page.
 * - Expiry reminders, by email and WhatsApp, once a day on each of the last 5 days before access ends
 *   (REMINDER_DAYS, from 10:00 India time). Five days before, Renew is not open yet: `yoga_renew_soon` says "from
 *   tomorrow"; from four days before, `yoga_access_ending` says renew now. Both have a first URL button ending in
 *   {{1}}, sent the course slug, so it opens the course page. A renewal moves the end date, which
 *   starts a fresh set; a cancelled or ended enrolment gets none.
 *
 * WhatsApp goes only when it is set up, the enrol form's confirmations box was not unticked, the number is usable,
 * not opted out (STOP; CONSENT.md) and allowed in test mode. The email goes to the address given at enrolment.
 * Logs carry the enrolment id and codes only: never a phone, an email or a name (rule 10).
 */
import { and, asc, eq, gt, lte } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { YogaNotice } from '@store/db';
import { brand } from './brand';
import { emailConfigured, sendEmail } from './email';
import { renderYogaReminder } from './emails/yoga-reminder';
import type { DbTx } from './inventory';
import { clean, isPhoneOptedOut } from './notifications';
import { normalizePhone } from './phone';
import { isAllowedRecipient, sendTemplate, whatsappConfigured, WhatsAppError } from './whatsapp';
import { safeError } from './whatsapp-bot/inbound';
import { dueExpiryReminder, REMINDER_DAYS } from './yoga-aureva-rules';

type Log = { info?: (msg: string) => void; warn?: (obj: object, msg: string) => void; error?: (err: unknown) => void };

/** Must match the approved templates exactly (brand/whatsapp/templates.json). */
export const YOGA_TEMPLATES = {
  purchase: { name: 'yoga_payment_received', language: 'en_US' },
  renewSoon: { name: 'yoga_renew_soon', language: 'en_US' },
  ending: { name: 'yoga_access_ending', language: 'en_US' },
} as const;

const SEND_TIMEOUT_MS = 10_000;
/** At most this many reminders a run; the rest go on the next run (hourly). */
export const YOGA_REMINDERS_PER_RUN = 50;

const day = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** The course page, where Renew is. */
export const courseUrl = (slug: string): string => `${brand.siteUrl}/yoga/courses/${slug}`;

/** Why no WhatsApp goes, before anything is looked up, or null when it may. Pure. */
export function yogaWhatsappSkip(
  to: { phone: string | null; whatsappUpdates: boolean | null },
  configured: boolean,
): 'not_configured' | 'no_updates' | 'no_phone' | null {
  if (!configured) return 'not_configured';
  if (to.whatsappUpdates === false) return 'no_updates';
  if (!to.phone || !normalizePhone(to.phone)) return 'no_phone';
  return null;
}

/** {{1}} name, {{2}} course, {{3}} access end date. */
export function purchaseParams(d: { name: string | null; courseTitle: string; endsAt: Date }): string[] {
  return [clean(d.name ?? '') || 'there', clean(d.courseTitle), day(d.endsAt)];
}

/** {{1}} name, {{2}} course, {{3}} access end date. The course page goes in the URL button (`courseUrl`'s slug). */
export function reminderParams(d: { name: string | null; courseTitle: string; endsAt: Date }): string[] {
  return [clean(d.name ?? '') || 'there', clean(d.courseTitle), day(d.endsAt)];
}

const errorCode = (err: unknown): string => (err instanceof WhatsAppError ? err.code : safeError(err));

/**
 * The opt-out check and the test-mode list, after the pure checks. A failed opt-out check throws: a number whose
 * opt-out could not be checked is never messaged.
 */
async function whatsappReason(phone: string): Promise<string | null> {
  if (await isPhoneOptedOut(phone)) return 'opted_out';
  if (!isAllowedRecipient(phone)) return 'not_allowlisted';
  return null;
}

// ---- After a payment ----

/** The WhatsApp "payment received" message. Called once after a payment commits, not awaited. Never throws. */
export async function notifyYogaPurchase(enrolmentId: string, log?: Log): Promise<void> {
  try {
    if (!db || !whatsappConfigured) return;
    const [en] = await db
      .select({
        name: schema.yogaEnrolments.patientName,
        phone: schema.yogaEnrolments.patientPhone,
        whatsappUpdates: schema.yogaEnrolments.whatsappUpdates,
        endsAt: schema.yogaEnrolments.endsAt,
        title: schema.yogaCourses.title,
      })
      .from(schema.yogaEnrolments)
      .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, schema.yogaEnrolments.courseId))
      .where(eq(schema.yogaEnrolments.id, enrolmentId))
      .limit(1);
    if (!en?.endsAt || yogaWhatsappSkip(en, whatsappConfigured)) return;
    const phone = normalizePhone(en.phone!)!;
    if (await whatsappReason(phone)) return;
    await sendTemplate({
      to: phone,
      template: YOGA_TEMPLATES.purchase.name,
      languageCode: YOGA_TEMPLATES.purchase.language,
      bodyParams: purchaseParams({ name: en.name, courseTitle: en.title, endsAt: en.endsAt }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (err) {
    log?.warn?.({ enrolmentId, err: errorCode(err) }, 'yoga purchase: WhatsApp template not sent');
  }
}

// ---- Expiry reminders ----

type Claimed = {
  name: string | null;
  email: string | null;
  phone: string | null;
  title: string;
  slug: string;
  endsAt: Date;
  sendEmail: boolean;
  sendWhatsapp: boolean;
};

/**
 * Claim one reminder: lock the row, check it is still active with the same end date and not yet reminded under
 * `key`, decide each channel, and record the notice (`sending` or `skipped:<reason>`) before anything is sent.
 * A crash after the claim loses at most one reminder; it never sends one twice.
 */
async function claimReminder(id: string, key: string, endsAt: Date, log?: Log): Promise<Claimed | null> {
  if (!db) return null;
  const e = schema.yogaEnrolments;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: e.status,
        endsAt: e.endsAt,
        notices: e.notices,
        name: e.patientName,
        email: e.patientEmail,
        phone: e.patientPhone,
        whatsappUpdates: e.whatsappUpdates,
        title: schema.yogaCourses.title,
        slug: schema.yogaCourses.slug,
      })
      .from(e)
      .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, e.courseId))
      .where(eq(e.id, id))
      .for('update', { of: e });
    if (!row || row.status !== 'active' || row.endsAt?.getTime() !== endsAt.getTime()) return null;
    if (row.notices[key]) return null;

    const emailState = !emailConfigured ? 'skipped:not_configured' : !row.email ? 'skipped:no_email' : 'sending';
    let whatsappState: string = 'sending';
    const pure = yogaWhatsappSkip(row, whatsappConfigured);
    if (pure) whatsappState = `skipped:${pure}`;
    else {
      try {
        const reason = await whatsappReason(normalizePhone(row.phone!)!);
        if (reason) whatsappState = `skipped:${reason}`;
      } catch (err) {
        // Not recorded, so the next run checks again.
        log?.warn?.({ enrolmentId: id, err: safeError(err) }, 'yoga reminder: opt-out check failed');
        return null;
      }
    }
    const notice: YogaNotice = { at: new Date().toISOString(), email: emailState, whatsapp: whatsappState };
    await tx.update(e).set({ notices: { ...row.notices, [key]: notice } }).where(eq(e.id, id));
    return {
      name: row.name,
      email: row.email,
      phone: row.phone,
      title: row.title,
      slug: row.slug,
      endsAt,
      sendEmail: emailState === 'sending',
      sendWhatsapp: whatsappState === 'sending',
    };
  });
}

/** Record how one channel went. Best effort: a failure is logged, never thrown. */
async function recordChannel(id: string, key: string, channel: 'email' | 'whatsapp', state: string, log?: Log): Promise<void> {
  if (!db) return;
  const e = schema.yogaEnrolments;
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ notices: e.notices }).from(e).where(eq(e.id, id)).for('update');
      const current = row?.notices[key];
      if (!row || !current) return;
      await tx
        .update(e)
        .set({ notices: { ...row.notices, [key]: { ...current, [channel]: state } } })
        .where(eq(e.id, id));
    });
  } catch (err) {
    log?.warn?.({ enrolmentId: id, err: safeError(err) }, 'yoga reminder: outcome not recorded');
  }
}

/**
 * Send the expiry reminders due now. Called by the hourly job inside its advisory-locked transaction (`tx` reads the
 * candidates); each reminder is claimed in its own short transaction. Returns a line for the job log, or null.
 */
export async function sendDueYogaReminders(tx: DbTx, log?: Log, now = new Date()): Promise<string | null> {
  if (!db || (!emailConfigured && !whatsappConfigured)) return null;
  const e = schema.yogaEnrolments;
  // Active access ending within the reminder days (one spare day for the India date boundary).
  const horizon = new Date(now.getTime() + (Math.max(...REMINDER_DAYS) + 1) * 86_400_000);
  const rows = await tx
    .select({ id: e.id, endsAt: e.endsAt, notices: e.notices })
    .from(e)
    .where(and(eq(e.status, 'active'), gt(e.endsAt, now), lte(e.endsAt, horizon)))
    .orderBy(asc(e.endsAt))
    .limit(500);

  let attempts = 0;
  const count = { email: 0, whatsapp: 0, skipped: 0, failed: 0 };
  for (const row of rows) {
    if (attempts >= YOGA_REMINDERS_PER_RUN) break;
    const due = dueExpiryReminder(row.endsAt, now, new Set(Object.keys(row.notices)));
    if (!due || !row.endsAt) continue;
    attempts += 1;
    const claim = await claimReminder(row.id, due.key, row.endsAt, log).catch((err) => {
      log?.warn?.({ enrolmentId: row.id, err: safeError(err) }, 'yoga reminder: claim failed');
      return null;
    });
    if (!claim) continue;
    if (!claim.sendEmail && !claim.sendWhatsapp) count.skipped += 1;
    const url = courseUrl(claim.slug);

    if (claim.sendEmail) {
      const mail = renderYogaReminder({ courseTitle: claim.title, endsAt: claim.endsAt, daysLeft: due.daysLeft, renewOpen: due.renewOpen, courseUrl: url });
      // No logger: sendEmail's log lines print the address.
      const result = await sendEmail({ to: claim.email!, ...mail }).catch(() => ({ sent: false, reason: 'provider_error' }));
      const reason = result.sent ? null : /^(not_configured|http_\d{3})$/.test(result.reason ?? '') ? result.reason : 'provider_error';
      await recordChannel(row.id, due.key, 'email', reason ? `failed:${reason}` : 'sent', log);
      if (reason) count.failed += 1;
      else count.email += 1;
    }
    if (claim.sendWhatsapp) {
      const template = due.renewOpen ? YOGA_TEMPLATES.ending : YOGA_TEMPLATES.renewSoon;
      try {
        await sendTemplate({
          to: normalizePhone(claim.phone!)!,
          template: template.name,
          languageCode: template.language,
          bodyParams: reminderParams({ name: claim.name, courseTitle: claim.title, endsAt: claim.endsAt }),
          // The template's first button opens <site>/yoga/courses/{{1}}.
          buttonUrlParam: claim.slug,
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        await recordChannel(row.id, due.key, 'whatsapp', 'sent', log);
        count.whatsapp += 1;
      } catch (err) {
        const code = errorCode(err);
        log?.warn?.({ enrolmentId: row.id, err: code }, 'yoga reminder: WhatsApp template not sent');
        await recordChannel(row.id, due.key, 'whatsapp', `failed:${code}`, log);
        count.failed += 1;
      }
    }
  }
  if (!attempts) return null;
  return `Yoga expiry reminders: ${count.email} emails, ${count.whatsapp} WhatsApp, ${count.skipped} skipped, ${count.failed} failed`;
}
