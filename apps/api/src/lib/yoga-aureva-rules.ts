/**
 * Rules for sending a paid yoga enrolment to Aureva Yoga (Keva-owned; see YOGA.md). Pure: no database, no
 * network, so lib/yoga.ts and lib/yoga-admin.ts can import it without `@store/db`. Unit-tested in
 * src/yoga-aureva.test.ts: retry schedule, phone format, how an Aureva answer becomes columns on the enrolment row,
 * and which rows a send may claim. lib/yoga-aureva.ts runs the claim and the send, and re-exports all of this.
 */
import type { AurevaResult } from './aureva';
import { normalizePhone } from './phone';

/** Minutes to wait after attempts 1..7. Attempt 8 is the last (about 22 hours in all). */
export const RETRY_GAPS_MIN = [1, 5, 15, 60, 180, 360, 720] as const;

/** When to try again after `attemptsMade` attempts; null once the schedule is used up. */
export function nextAttemptAt(attemptsMade: number, now: Date): Date | null {
  const gap = RETRY_GAPS_MIN[attemptsMade - 1];
  if (attemptsMade < 1 || gap === undefined) return null;
  return new Date(now.getTime() + gap * 60_000);
}

/** Indian numbers go as the 10 digits; others as digits with the country code. Invalid gives null. */
export function aurevaPhone(raw: string): string | null {
  const n = normalizePhone(raw);
  if (!n) return null;
  return n.length === 12 && n.startsWith('91') ? n.slice(2) : n;
}

export type AurevaPatch = {
  aurevaStatus: 'pending' | 'enrolled' | 'already_enrolled' | 'failed';
  aurevaCourseStatus?: string | null;
  aurevaNewUser?: boolean | null;
  aurevaError: string | null;
  aurevaNextAttemptAt: Date | null;
  aurevaEnrolledAt?: Date;
  aurevaEmailSent?: boolean | null;
  /** Aureva's own end date; replaces Keva's estimate. */
  endsAt?: Date;
};

/** Access per month paid, and the spare days Aureva adds in case a renewal is late (its rule, API v2.1). */
export const DAYS_PER_MONTH = 31;
export const SPARE_DAYS = 3;
/**
 * A course can be renewed from this many days before access ends: from day 30 of a one-month purchase (access runs
 * 31 + 3 = 34 days), a decision of Keva's (27 Dec 2026). Aureva counts a renewal from the renewal day and does not
 * add the days left, so an earlier renewal would lose paid days; renewing on day 30 loses at most one.
 */
export const RENEW_WINDOW_DAYS = 4;
const DAY_MS = 86_400_000;

/** When access ends for a payment of `months` taken at `from`. Aureva counts from the day of the call. */
export function accessEndsAt(from: Date, months: number): Date {
  return new Date(from.getTime() + (months * DAYS_PER_MONTH + SPARE_DAYS) * DAY_MS);
}

/** A renewal never shortens access: the later of the current end and the new one. */
export function extendedEndsAt(current: Date | null, from: Date, months: number): Date {
  const next = accessEndsAt(from, months);
  return current && current.getTime() > next.getTime() ? current : next;
}

// ---- Days in India (UTC+05:30, no daylight saving) ----

const IST_OFFSET_MS = 330 * 60_000;
const istDayNumber = (d: Date): number => Math.floor((d.getTime() + IST_OFFSET_MS) / DAY_MS);

/**
 * Calendar days in India from `now` to the day access ends: 0 on the last day, 1 the day before, negative once it has
 * passed. Reminders and the renew window both count this way, so "you can renew from tomorrow" is true all day.
 */
export function daysLeft(endsAt: Date, now: Date): number {
  return istDayNumber(endsAt) - istDayNumber(now);
}

/** The hour of the day in India, 0 to 23. */
export const istHour = (now: Date): number => new Date(now.getTime() + IST_OFFSET_MS).getUTCHours();

/**
 * Whether a paid enrolment can be paid for again now: access has ended, or ends within the renew window, counted in
 * India calendar days (from day 30 of a one-month purchase, whatever the hour). An enrolment with no end date (made
 * before access had one, or a course with none at Aureva) cannot.
 */
export function renewable(endsAt: Date | null, now: Date): boolean {
  return !!endsAt && daysLeft(endsAt, now) <= RENEW_WINDOW_DAYS;
}

// ---- Expiry reminders ----

/** Reminders go out on these days before access ends (Keva's decision, 28 Dec 2026: the last 5 days). */
export const REMINDER_DAYS = [5, 4, 3, 2, 1] as const;
/** Not before 10:00 or from 21:00 in India: a reminder missed in the evening goes the next morning, if still due. */
export const REMINDER_HOURS = { from: 10, until: 21 } as const;

/** A reminder's record key: one per day before the end, per end date, so a renewal starts a fresh set. */
export const reminderKey = (days: number, endsAt: Date): string => `expiry:${days}:${endsAt.toISOString()}`;

/**
 * The expiry reminder due now for access ending at `endsAt`, or null. Due when today (in India) is one of the
 * REMINDER_DAYS before the end, inside REMINDER_HOURS, and not already recorded in `sent`. `renewOpen` says whether
 * Renew is already offered (the day-5 message says "from tomorrow" instead).
 */
export function dueExpiryReminder(
  endsAt: Date | null,
  now: Date,
  sent: ReadonlySet<string>,
): { key: string; daysLeft: number; renewOpen: boolean } | null {
  if (!endsAt || endsAt.getTime() <= now.getTime()) return null;
  const hour = istHour(now);
  if (hour < REMINDER_HOURS.from || hour >= REMINDER_HOURS.until) return null;
  const left = daysLeft(endsAt, now);
  if (!(REMINDER_DAYS as readonly number[]).includes(left)) return null;
  const key = reminderKey(left, endsAt);
  if (sent.has(key)) return null;
  return { key, daysLeft: left, renewOpen: renewable(endsAt, now) };
}

/** Whether access is over. No end date means it is not. */
export const accessEnded = (endsAt: Date | null, now: Date): boolean => !!endsAt && endsAt.getTime() <= now.getTime();

/** The enrolment-row columns to write after an attempt. `attemptsMade` counts this attempt. */
export function applyOutcome(
  attemptsMade: number,
  result: AurevaResult,
  now: Date,
  opts: { manual?: boolean } = {},
): AurevaPatch {
  switch (result.kind) {
    case 'enrolled':
      return {
        aurevaStatus: 'enrolled',
        ...(result.courseStatus ? { aurevaCourseStatus: result.courseStatus } : {}),
        ...(result.newUser !== null ? { aurevaNewUser: result.newUser } : {}),
        aurevaError: null,
        aurevaNextAttemptAt: null,
        aurevaEnrolledAt: now,
        // A renewal sends no email, so its answer leaves the first one's result as it is.
        ...(result.emailSent !== null ? { aurevaEmailSent: result.emailSent } : {}),
        ...(result.accessEndsAt ? { endsAt: new Date(result.accessEndsAt) } : {}),
      };
    case 'already_enrolled':
      return {
        aurevaStatus: attemptsMade === 1 && !opts.manual ? 'already_enrolled' : 'enrolled',
        aurevaError: null,
        aurevaNextAttemptAt: null,
        aurevaEnrolledAt: now,
      };
    case 'rejected':
      return { aurevaStatus: 'failed', aurevaError: result.reason, aurevaNextAttemptAt: null };
    case 'retry': {
      const next = opts.manual ? null : nextAttemptAt(attemptsMade, now);
      return {
        aurevaStatus: next ? 'pending' : 'failed',
        aurevaError: result.reason,
        aurevaNextAttemptAt: next,
      };
    }
  }
}

/** No second claim within this long of the last attempt: verify, webhook and the job cannot double-send. */
export const CLAIM_GAP_MS = 30_000;

/** The one list of Aureva statuses a send may claim; the SQL claim and `canClaim` both read it. */
export const claimableStatuses = (manual: boolean): string[] =>
  manual ? ['pending', 'failed', 'already_enrolled', 'enrolled'] : ['pending'];

/**
 * Whether an enrolment row may be claimed for a send now. The SQL claim (`claimWhere` in lib/yoga-aureva.ts) mirrors
 * this. An automatic send also waits until `aurevaNextAttemptAt` is due (or unset), so a second API instance cannot
 * re-send early and use up the attempts; a manual resend does not wait.
 */
export function canClaim(
  row: { status: string; aurevaStatus: string; aurevaLastAttemptAt: Date | null; aurevaNextAttemptAt: Date | null },
  now: Date,
  manual: boolean,
): boolean {
  if (row.status !== 'active') return false;
  if (!claimableStatuses(manual).includes(row.aurevaStatus)) return false;
  if (!manual && row.aurevaNextAttemptAt && row.aurevaNextAttemptAt.getTime() > now.getTime()) return false;
  return !row.aurevaLastAttemptAt || now.getTime() - row.aurevaLastAttemptAt.getTime() >= CLAIM_GAP_MS;
}
