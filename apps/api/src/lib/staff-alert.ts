/**
 * Staff alert email for every new enquiry, call-back request and consultation booking.
 * appointments (Keva-owned module, see APPOINTMENTS.md)
 *
 * Sent once per request to each address in STAFF_ALERT_EMAILS (comma-separated), from every place a request is
 * saved: the website form, the consultation page, the website chat and the WhatsApp menu. Call after the request's
 * own commit, not awaited. Never throws.
 *
 * Once only: under a row lock the row's `answers._staffAlert` is set and committed before anything is sent (as
 * consultation-notify.ts does), so a repeated call, a retry or two paths for one request send nothing more. A crash
 * after the claim loses the alert; it never sends two.
 *
 * The email carries who to call and where to look: name, phone, email, kind, source, branch, preferred date and
 * payment state. Never the concern, the typed answers or the note (they can describe a health problem); staff read
 * those in the admin. Logs carry the request id and an error code only.
 */
import { eq } from 'drizzle-orm';
import { EMAIL_RE } from '@store/core';
import { db, schema } from '@store/db';
import { sendEmail } from './email';
import { brand } from './brand';
import { formatBookingDate, stateOf } from './consultation';
import { esc, heading, paragraph, row, shell } from './emails/layout';
import { safeError } from './whatsapp-bot/inbound';
import type { AppointmentKind, AppointmentSource } from './appointments';

type Log = { warn?: (o: object, m: string) => void };

/** The `answers` key that marks the alert as sent. Underscore keys are hidden in the admin. */
export const STAFF_ALERT_KEY = '_staffAlert';
/** One send may take at most this long. */
const SEND_TIMEOUT_MS = 10_000;
/** More than this many addresses is a mistake in the setting, not a staff list. */
const MAX_RECIPIENTS = 10;

const KIND_LABELS: Record<AppointmentKind, string> = {
  appointment: 'Consultation booking',
  enquiry: 'Enquiry',
  callback: 'Call-back request',
};

const SOURCE_LABELS: Record<AppointmentSource, string> = {
  website: 'Website form',
  chatbot: 'Website chat',
  whatsapp: 'WhatsApp',
};

const PAYMENT_LABELS: Record<string, string> = {
  pending: 'Payment started, not finished',
  paid: 'Paid online',
  unpaid: 'Pay at the centre',
  offered: 'Online payment offered',
  refunded: 'Refunded',
};

/** The staff addresses from a comma- or space-separated setting: trimmed, lower-cased, deduplicated, valid only. */
export function parseRecipients(raw: string | undefined | null): string[] {
  const valid = EMAIL_RE;
  const list = (raw ?? '')
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => valid.test(s));
  return [...new Set(list)].slice(0, MAX_RECIPIENTS);
}

export interface StaffAlertRow {
  id: string;
  kind: AppointmentKind;
  source: AppointmentSource;
  name: string | null;
  phone: string | null;
  email: string | null;
  location: string | null;
  preferredDate: string | null;
  answers: unknown;
  createdAt: Date;
}

/** Where staff open the request: Appointments for bookings, Appointments → Enquiries for the rest. */
export function adminLink(adminBase: string, r: Pick<StaffAlertRow, 'id' | 'kind'>): string | null {
  const base = adminBase.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) return null;
  const path = r.kind === 'appointment' ? '/appointments' : '/appointments/enquiries';
  return `${base}${path}?id=${encodeURIComponent(r.id)}`;
}

/** "25 Dec 2026, 3:05 pm" in India time. */
function receivedAt(d: Date): string {
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

/** The alert email. Pure: everything it shows comes from `r`. */
export function staffAlertEmail(
  r: StaffAlertRow,
  adminBase: string,
): { subject: string; html: string; text: string } {
  const kind = KIND_LABELS[r.kind] ?? 'Request';
  const name = r.name?.trim() || 'No name given';
  const payment = stateOf(r.answers)?.payment;
  const fields: [string, string][] = [
    ['Type', kind],
    ['Received through', SOURCE_LABELS[r.source] ?? r.source],
    ['Name', name],
    ['Phone', r.phone?.trim() || '—'],
    ['Email', r.email?.trim() || '—'],
    ...(r.location?.trim() ? ([['Branch', r.location.trim()]] as [string, string][]) : []),
    ...(r.preferredDate ? ([['Preferred date', formatBookingDate(r.preferredDate)]] as [string, string][]) : []),
    ...(payment ? ([['Payment', PAYMENT_LABELS[payment] ?? payment]] as [string, string][]) : []),
    ['Received', receivedAt(r.createdAt)],
  ];
  const where = r.location?.trim() ? ` · ${r.location.trim()}` : '';
  const subject = `New ${kind.toLowerCase()}: ${name}${where}`;
  const link = adminLink(adminBase, r);
  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;font-size:14px;line-height:1.5">
${fields
  .map(
    ([k, v]) =>
      `<tr><td style="padding:6px 12px 6px 0;color:#8B8580;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;color:#1C1917">${esc(v)}</td></tr>`,
  )
  .join('\n')}
</table>`;
  const note = 'The concern and any details the customer typed are in the admin.';
  const body = row(
    `${heading(name)}
     ${table}
     <div style="margin-top:16px">${paragraph(esc(note))}</div>
     ${link ? `<div style="margin-top:12px">${paragraph(`<a href="${esc(link)}" style="color:#A16207;font-weight:600">Open in the admin</a>`)}</div>` : ''}`,
    '28px 36px 0',
  );
  const html = shell({ title: `${subject} | ${brand.name}`, preheader: `${kind} received through ${SOURCE_LABELS[r.source] ?? r.source}`, body });
  const text = [
    `New ${kind.toLowerCase()}`,
    '',
    ...fields.map(([k, v]) => `${k}: ${v}`),
    '',
    note,
    ...(link ? [`Open in the admin: ${link}`] : []),
  ].join('\n');
  return { subject, html, text };
}

/** The row, with the alert marked sent, or null when there is nothing to send (missing, or already sent). */
async function claim(appointmentId: string): Promise<StaffAlertRow | null> {
  if (!db) return null;
  const a = schema.appointments;
  return db.transaction(async (tx) => {
    const [r] = await tx
      .select({
        id: a.id,
        kind: a.kind,
        source: a.source,
        name: a.name,
        phone: a.phone,
        email: a.email,
        location: a.location,
        preferredDate: a.preferredDate,
        answers: a.answers,
        createdAt: a.createdAt,
      })
      .from(a)
      .where(eq(a.id, appointmentId))
      .for('update');
    if (!r) return null;
    const answers = (r.answers && typeof r.answers === 'object' ? r.answers : {}) as Record<string, unknown>;
    if (answers[STAFF_ALERT_KEY]) return null;
    await tx
      .update(a)
      .set({ answers: { ...answers, [STAFF_ALERT_KEY]: { at: new Date().toISOString() } } })
      .where(eq(a.id, appointmentId));
    return r as StaffAlertRow;
  });
}

/** `sendEmail` takes no abort signal (engine file): race it with a timer instead. */
function withTimeout<T>(run: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([run, late]).finally(() => clearTimeout(timer));
}

/**
 * Email the staff about one new request, once. Does nothing when STAFF_ALERT_EMAILS is empty. Call after the
 * request's commit, not awaited. Never throws.
 */
export async function alertStaff(appointmentId: string | null | undefined, log: Log): Promise<void> {
  if (!appointmentId) return;
  const to = parseRecipients(process.env.STAFF_ALERT_EMAILS);
  if (!to.length) return;
  try {
    const r = await claim(appointmentId);
    if (!r) return;
    const mail = staffAlertEmail(r, process.env.ADMIN_BASE_URL ?? '');
    // No logger: sendEmail's own log lines print the recipient's address.
    const results = await Promise.all(
      to.map((addr) =>
        withTimeout(sendEmail({ to: addr, ...mail }), SEND_TIMEOUT_MS).catch(() => ({ sent: false, reason: 'error' })),
      ),
    );
    const failed = results.filter((x) => !x.sent && x.reason !== 'not_configured').length;
    if (failed) log.warn?.({ appointment: appointmentId, failed, of: to.length }, 'staff alert: email not sent');
  } catch (err) {
    log.warn?.({ appointment: appointmentId, err: safeError(err) }, 'staff alert: not sent');
  }
}
