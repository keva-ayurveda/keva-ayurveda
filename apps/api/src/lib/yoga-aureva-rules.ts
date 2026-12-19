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
};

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
        aurevaCourseStatus: result.courseStatus,
        aurevaNewUser: result.newUser,
        aurevaError: null,
        aurevaNextAttemptAt: null,
        aurevaEnrolledAt: now,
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
