/**
 * Appointments, enquiries and call-back requests (the `appointments` table), from the WhatsApp menu
 * or the website form (docs/plans/whatsapp-cloud-api.md, Phases 4 and 5).
 *
 * This file holds the pure parts, unit-tested without a database (src/appointments.test.ts):
 * the website form's body, the confirm-message channel decision, date-time wording in India, the
 * small notification log kept in `answers._notifications`, and the reminder settings and windows.
 * Sending lives in ./appointment-notify.
 */
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { normalizePhone } from './phone';
import { zOptionalEmail, zPersonName, zPhoneDigits } from './validators';

export const APPOINTMENT_KINDS = ['appointment', 'enquiry', 'callback'] as const;
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];

export const APPOINTMENT_STATUSES = ['new', 'confirmed', 'completed', 'no_show', 'cancelled'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_SOURCES = ['whatsapp', 'website', 'chatbot'] as const;
export type AppointmentSource = (typeof APPOINTMENT_SOURCES)[number];

/** What the public endpoint may store: the site's form or the site's chat. Never 'whatsapp'. */
export const WEBSITE_APPOINTMENT_SOURCES = ['website', 'chatbot'] as const satisfies readonly AppointmentSource[];
/** What the public endpoint may store. A call-back request only comes from the WhatsApp menu. */
export const WEBSITE_APPOINTMENT_KINDS = ['appointment', 'enquiry'] as const satisfies readonly AppointmentKind[];

/** Approved utility templates (docs/whatsapp-templates.md): {{1}} location, {{2}} date and time. */
export const APPOINTMENT_TEMPLATES = {
  confirmed: { name: 'appointment_confirmed', language: 'en_US' },
  reminder: { name: 'appointment_reminder', language: 'en_US' },
} as const;

// ---- Dates (Asia/Kolkata, UTC+05:30, no daylight saving) ----

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Today's date in India, YYYY-MM-DD. */
export function istDate(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * An appointment time as the customer reads it, in India: "Mon 7 Dec, 11:00 am". Short enough
 * for a 30-character template parameter.
 */
export function formatWhen(at: Date): string {
  const ist = new Date(at.getTime() + IST_OFFSET_MS); // its UTC fields read as the IST wall clock
  const h24 = ist.getUTCHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const min = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 < 12 ? 'am' : 'pm';
  return `${WEEKDAYS[ist.getUTCDay()]} ${ist.getUTCDate()} ${MONTHS[ist.getUTCMonth()]}, ${h12}:${min} ${ampm}`;
}

/**
 * True when a confirmation time is earlier than the current minute. Staff confirm or move an
 * appointment to a time from now on, never into the past (the admin picker has no seconds, so the
 * current minute still counts as now).
 */
export function isPastConfirmation(confirmedFor: Date, now: Date): boolean {
  return Math.floor(confirmedFor.getTime() / 60_000) < Math.floor(now.getTime() / 60_000);
}

/**
 * True when a confirmation falls on a day (India time) before the one the customer booked. Any time on the booked
 * day is allowed: bookings hold a date, not a time. No booked date means no such limit.
 */
export function isBeforeBookedDay(confirmedFor: Date, preferredDate: string | null): boolean {
  return !!preferredDate && istDate(confirmedFor) < preferredDate;
}

// ---- Website form (POST /v1/appointments) ----

/** How far ahead the website form may ask for a date. */
export const WEBSITE_BOOKING_MAX_DAYS = 90;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

// appointments (Keva-owned module, see APPOINTMENTS.md): a hidden tag a page can put on an enquiry.
// Only listed values are accepted, so a general enquiry can never ask for a tag-only reply.
export const ENQUIRY_TAGS = ['swarnabindu_dates'] as const;
export type EnquiryTag = (typeof ENQUIRY_TAGS)[number];

/**
 * The website booking form. `website` is a honeypot: a field people never see, so only a bot fills
 * it (parseWebsiteAppointment answers those with a silent success). `preferredDate` must fall
 * between today and 90 days ahead, in India.
 */
export function websiteAppointmentSchema(now: Date = new Date()) {
  const today = istDate(now);
  const last = addDaysIso(today, WEBSITE_BOOKING_MAX_DAYS);
  return z
    .object({
      name: zPersonName,
      phone: zPhoneDigits,
      email: zOptionalEmail,
      topic: optionalText(500),
      location: optionalText(120),
      preferredDate: z
        .union([
          z.literal(''),
          z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
            .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && addDaysIso(d, 0) === d, 'not a real date')
            .refine((d) => d >= today && d <= last, `must be between ${today} and ${last}`),
        ])
        .optional()
        .transform((v) => (v ? v : undefined)),
      website: z.literal('').optional(),
      /** Which part of the site sent it. Left out by the booking form, which is 'website'. */
      source: z.enum(WEBSITE_APPOINTMENT_SOURCES).default('website'),
      kind: z.enum(WEBSITE_APPOINTMENT_KINDS).default('appointment'),
      // The form's two tick boxes, saved as a consent record (lib/consent.ts; consent, Keva-owned, see CONSENT.md)
      contactConsent: z.boolean().optional(),
      whatsappUpdates: z.boolean().optional(),
      // appointments (Keva-owned module, see APPOINTMENTS.md): saved as answers._tag
      tag: z.enum(ENQUIRY_TAGS).optional(),
    })
    .strict();
}

export type WebsiteAppointment = z.output<ReturnType<typeof websiteAppointmentSchema>>;

export type WebsiteAppointmentParse =
  | { kind: 'ok'; data: WebsiteAppointment }
  | { kind: 'honeypot' }
  | { kind: 'invalid'; fields: string[] };

/**
 * Read a website booking. A filled honeypot is recognised before anything else, so a bot gets the
 * same `{ok:true}` whether or not the rest of its body was valid, and nothing is stored.
 */
export function parseWebsiteAppointment(body: unknown, now: Date = new Date()): WebsiteAppointmentParse {
  if (body && typeof body === 'object') {
    const trap = (body as { website?: unknown }).website;
    if (trap !== undefined && trap !== null && trap !== '') return { kind: 'honeypot' };
  }
  const parsed = websiteAppointmentSchema(now).safeParse(body);
  if (parsed.success) return { kind: 'ok', data: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'body')))];
  return { kind: 'invalid', fields };
}

// ---- Admin search (GET /v1/admin/appointments?q=) ----

/** Longest search term the admin list takes. */
export const APPOINTMENT_SEARCH_MAX = 80;

/** `%term%` for ILIKE, with the wildcard characters in `term` escaped. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
}

export type AppointmentSearch =
  /** Match the stored phone number. */
  | { kind: 'phone'; pattern: string }
  /** Match name, email, location or topic, case-insensitive. */
  | { kind: 'text'; pattern: string };

/**
 * What the one admin search box means. Spaces, `+`, `-` and brackets are taken out; if digits
 * only are left, however few, it is a phone search, so the list narrows from the first digit typed
 * (appointments, Keva-owned module, see APPOINTMENTS.md: a 1-2 digit search used to look at names only
 * and find nothing). Anything else is a text search for the words as typed. Null when there is nothing
 * to search for.
 *
 * Phones are stored as normalizePhone leaves them: digits with the country code, `919876543210`.
 * So `+91 98765…` and `91 98765…` match as typed, and a full number typed with the trunk `0`
 * (11 digits) has the `0` dropped.
 */
export function parseAppointmentSearch(q: string | undefined | null): AppointmentSearch | null {
  const term = (q ?? '').trim();
  if (!term) return null;
  const compact = term.replace(/[\s+\-()[\]{}]/g, '');
  if (/^\d+$/.test(compact)) {
    const digits = compact.length === 11 && compact.startsWith('0') ? compact.slice(1) : compact;
    return { kind: 'phone', pattern: `%${digits}%` };
  }
  return { kind: 'text', pattern: likePattern(term) };
}

// ---- Admin location filter (GET /v1/admin/appointments?location=) ----
// appointments (Keva-owned module, see APPOINTMENTS.md)

/** Most place names one location filter takes (a branch and its other spellings). */
export const APPOINTMENT_LOCATION_TERMS = 6;

/**
 * The admin's location filter: comma-separated place names, any of which may appear in the stored
 * location. Locations are free text written by several sources ("JP Nagar", "Bangalore - JP Nagar"),
 * so each name is matched as a part of the text, case-insensitive. Returns ILIKE patterns, at most
 * APPOINTMENT_LOCATION_TERMS of them; empty when there is nothing to filter by.
 */
export function parseLocationFilter(raw: string | undefined | null): string[] {
  const terms = (raw ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && t.length <= 60);
  return [...new Set(terms)].slice(0, APPOINTMENT_LOCATION_TERMS).map(likePattern);
}

// ---- Confirming: which channel tells the customer ----

/** Meta's customer service window: free-form messages only within 24 h of the customer's last message. */
export const SESSION_WINDOW_MS = DAY_MS;

export type ConfirmSkipReason = 'opted_out' | 'not_allowlisted' | 'no_phone' | 'not_configured';

export type ConfirmChannel =
  | { channel: 'session' }
  | { channel: 'template' }
  | { channel: 'none'; reason: ConfirmSkipReason };

/**
 * How a confirmation reaches the customer. Pure.
 * - `session`: they wrote to us less than 24 h ago, so the store's own confirmation text goes
 *   through the bot's outbox (free inside the window).
 * - `template`: otherwise the approved `appointment_confirmed` template, which needs a phone.
 * - `none`: staff call the customer instead; `reason` says why.
 * An opted-out phone (STOP) or a number outside the test allowlist gets nothing.
 */
export function decideConfirmChannel(input: {
  lastInboundAt: Date | null;
  now: Date;
  hasPhone: boolean;
  optedOut: boolean;
  /** False while WHATSAPP_TEST_RECIPIENTS is set and this customer is not on it. */
  allowed?: boolean;
  /** False when the store has no menu (and so no confirmation text) configured. */
  hasSessionText?: boolean;
  /** False when WhatsApp credentials are missing. */
  configured?: boolean;
}): ConfirmChannel {
  if (input.configured === false) return { channel: 'none', reason: 'not_configured' };
  if (input.optedOut) return { channel: 'none', reason: 'opted_out' };
  if (input.allowed === false) return { channel: 'none', reason: 'not_allowlisted' };
  const inWindow =
    !!input.lastInboundAt && input.now.getTime() - input.lastInboundAt.getTime() < SESSION_WINDOW_MS;
  if (inWindow && input.hasSessionText !== false) return { channel: 'session' };
  if (input.hasPhone) return { channel: 'template' };
  return { channel: 'none', reason: 'no_phone' };
}

/** The flow's `confirmation.text` with `{location}` and `{when}` filled in. An empty location leaves no gap. */
export function fillConfirmationText(text: string, values: { location: string | null; when: string }): string {
  return text
    .replaceAll('{location}', values.location?.trim() ?? '')
    .replaceAll('{when}', values.when)
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.!?])/g, '$1')
    .trim();
}

// ---- answers._notifications: a short log of what the customer was sent ----

export interface AppointmentNotificationEntry {
  /**
   * `confirm:<confirmedFor ISO>`, `reminder:<hours>:<confirmedFor ISO>` (WhatsApp) or
   * `reminder-email:<hours>:<confirmedFor ISO>` (email; appointments, Keva-owned module, see APPOINTMENTS.md).
   */
  key: string;
  kind: 'confirmation' | 'reminder';
  channel: 'session' | 'template' | 'email' | 'none';
  /**
   * `sending` is written before a reminder goes out, so a crash can never send it twice. A session
   * message is stored as `queued`; `delivered` (and a later `sent`/`failed`) is read from its outbox
   * row when the admin loads it (withOutboxOutcomes), never written back here.
   */
  outcome: 'queued' | 'sent' | 'delivered' | 'skipped' | 'failed' | 'sending';
  reason?: string;
  messageId?: string;
  /** A session message's `wa_outbox` row, whose status the delivery receipts keep current. */
  outboxId?: string;
  at: string;
}

/** Entries kept per appointment; the oldest go first. */
export const MAX_NOTIFICATION_ENTRIES = 20;

/** The `_notifications` list from a stored `answers` value (anything malformed reads as empty). */
export function notificationsOf(answers: unknown): AppointmentNotificationEntry[] {
  if (!answers || typeof answers !== 'object') return [];
  const list = (answers as { _notifications?: unknown })._notifications;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (e): e is AppointmentNotificationEntry => !!e && typeof e === 'object' && typeof (e as { key?: unknown }).key === 'string',
  );
}

/**
 * `answers` with an entry added to `_notifications`, or replacing the last entry with the same key
 * (a reminder's `sending` becoming `sent`). Kept to the newest MAX_NOTIFICATION_ENTRIES.
 */
export function withNotification(answers: unknown, entry: AppointmentNotificationEntry): Record<string, unknown> {
  const base = answers && typeof answers === 'object' && !Array.isArray(answers) ? { ...(answers as Record<string, unknown>) } : {};
  const list = notificationsOf(base);
  const at = list.map((e) => e.key).lastIndexOf(entry.key);
  const next = at >= 0 ? [...list.slice(0, at), entry, ...list.slice(at + 1)] : [...list, entry];
  return { ...base, _notifications: next.slice(-MAX_NOTIFICATION_ENTRIES) };
}

/** The outbox rows behind these appointments' session messages, for one status lookup. */
export function outboxIdsOf(rows: { answers: unknown }[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) for (const e of notificationsOf(row.answers)) if (e.outboxId) ids.add(e.outboxId);
  return [...ids];
}

const OUTBOX_OUTCOMES = new Set(['queued', 'sent', 'delivered', 'failed']);

/**
 * `answers` with each session message's outcome taken from its outbox row (`statuses`: outbox id →
 * `wa_outbox.status`), so the admin sees Sent, Delivered or Failed instead of the Queued logged at
 * enqueue time. Returns `answers` itself when nothing changes.
 */
export function withOutboxOutcomes<T>(answers: T, statuses: ReadonlyMap<string, string>): T {
  const list = notificationsOf(answers);
  let changed = false;
  const next = list.map((e) => {
    const status = e.outboxId ? statuses.get(e.outboxId) : undefined;
    if (!status || !OUTBOX_OUTCOMES.has(status) || status === e.outcome) return e;
    changed = true;
    return { ...e, outcome: status as AppointmentNotificationEntry['outcome'] };
  });
  return changed ? ({ ...(answers as Record<string, unknown>), _notifications: next } as T) : answers;
}

export function confirmationKey(confirmedFor: Date): string {
  return `confirm:${confirmedFor.toISOString()}`;
}

// ---- Reminders (settings key whatsapp_reminders) ----

export const WHATSAPP_REMINDERS_KEY = 'whatsapp_reminders';

export const whatsappRemindersSchema = z.object({
  enabled: z.boolean(),
  /** Hours before the appointment to send a reminder, e.g. [24] or [24, 2]. */
  hoursBefore: z.array(z.number().int().min(1).max(168)).min(1).max(3),
});
export type WhatsappReminders = z.infer<typeof whatsappRemindersSchema>;

/** Off until a store turns it on, so no store starts sending reminders on upgrade. */
export const DEFAULT_WHATSAPP_REMINDERS: WhatsappReminders = { enabled: false, hoursBefore: [24] };

/** Stored settings merged over the defaults; hours de-duplicated, largest first; anything malformed is the default. */
export function parseWhatsappReminders(value: unknown): WhatsappReminders {
  const merged = { ...DEFAULT_WHATSAPP_REMINDERS, ...(value && typeof value === 'object' ? value : {}) };
  const parsed = whatsappRemindersSchema.safeParse(merged);
  if (!parsed.success) return { ...DEFAULT_WHATSAPP_REMINDERS, hoursBefore: [...DEFAULT_WHATSAPP_REMINDERS.hoursBefore] };
  return { enabled: parsed.data.enabled, hoursBefore: [...new Set(parsed.data.hoursBefore)].sort((a, b) => b - a) };
}

export async function loadWhatsappReminders(): Promise<WhatsappReminders> {
  if (!db) return parseWhatsappReminders(undefined);
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, WHATSAPP_REMINDERS_KEY))
    .limit(1);
  return parseWhatsappReminders(row?.value);
}

/**
 * How long a reminder stays due: the reminder for `h` goes on the first job run once the
 * appointment is at most h hours away and still more than h − 1 hours away. The job runs every
 * 10 minutes, so an hour gives it several chances; once that hour has passed (say the appointment
 * was confirmed only h − 2 hours ahead) the reminder for that `h` is not sent late.
 */
export const REMINDER_WINDOW_MS = HOUR_MS;

/** Which message a reminder key is for: the WhatsApp template, or the email (Keva-owned, see APPOINTMENTS.md). */
export type ReminderChannel = 'whatsapp' | 'email';

/** A reminder's key: a rescheduled appointment (new confirmedFor) gets a fresh one. Each channel has its own. */
export function reminderKey(hours: number, confirmedFor: Date, channel: ReminderChannel = 'whatsapp'): string {
  return `${channel === 'email' ? 'reminder-email' : 'reminder'}:${hours}:${confirmedFor.toISOString()}`;
}

/**
 * The confirmedFor window for the reminder `h` hours before: (now+h−1h, now+h], that is
 * `confirmedFor > from` and `confirmedFor <= to`. The job queries each window on its own, so a
 * busy short window can't crowd out a longer one.
 */
export function reminderWindow(now: Date, hours: number): { from: Date; to: Date } {
  const to = now.getTime() + hours * HOUR_MS;
  return { from: new Date(to - REMINDER_WINDOW_MS), to: new Date(to) };
}

/**
 * The reminders due now for one appointment: each `h` whose window (now+h−1h, now+h] holds
 * `confirmedFor` and whose key is not already logged. Pure.
 */
export function dueReminders(
  confirmedFor: Date,
  now: Date,
  hoursBefore: readonly number[],
  loggedKeys: ReadonlySet<string>,
  channel: ReminderChannel = 'whatsapp',
): { hours: number; key: string }[] {
  const t = confirmedFor.getTime();
  const due: { hours: number; key: string }[] = [];
  for (const h of hoursBefore) {
    const { from, to } = reminderWindow(now, h);
    if (t <= from.getTime() || t > to.getTime()) continue;
    const key = reminderKey(h, confirmedFor, channel);
    if (!loggedKeys.has(key)) due.push({ hours: h, key });
  }
  return due;
}
