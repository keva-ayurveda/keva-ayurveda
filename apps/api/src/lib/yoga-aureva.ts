/**
 * Sending a paid yoga enrolment to Aureva Yoga. The pure rules (retry schedule, phone format, how an Aureva answer
 * becomes columns on the enrolment row, `canClaim`) live in ./yoga-aureva-rules and are re-exported here. This file
 * adds `claimWhere` (the SQL claim), `claimAndSend`, whose database steps are injected (unit-tested in
 * src/yoga-aureva.test.ts), and `sendEnrolmentToAureva`, which runs the SQL claim and the writes and calls Aureva.
 * Patient details are never logged here.
 */
import { and, asc, desc, eq, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { aurevaConfigured, enrolAtAureva, type AurevaResult } from './aureva';
import { purgeYogaTag } from './storefront-cache';
import { CLAIM_GAP_MS, aurevaPhone, applyOutcome, claimableStatuses, type AurevaPatch } from './yoga-aureva-rules';

export {
  CLAIM_GAP_MS,
  RETRY_GAPS_MIN,
  applyOutcome,
  aurevaPhone,
  canClaim,
  nextAttemptAt,
  type AurevaPatch,
} from './yoga-aureva-rules';

/**
 * The claim's WHERE clause (database clock). Mirrors `canClaim`. The automatic claim also needs the next attempt due:
 * every row the retry job's `dueWhere` (jobs/yoga-aureva.ts) selects passes it, and confirmation sets the next attempt
 * to the database's `now()`, so the send right after a payment passes it too.
 */
export function claimWhere(enrolmentId: string, manual: boolean): SQL | undefined {
  const en = schema.yogaEnrolments;
  return and(
    eq(en.id, enrolmentId),
    eq(en.status, 'active'),
    inArray(en.aurevaStatus, claimableStatuses(manual)),
    manual ? undefined : or(isNull(en.aurevaNextAttemptAt), lte(en.aurevaNextAttemptAt, sql`now()`)),
    or(
      isNull(en.aurevaLastAttemptAt),
      lte(en.aurevaLastAttemptAt, sql`now() - interval '${sql.raw(String(CLAIM_GAP_MS / 1000))} seconds'`),
    ),
  );
}

type Log = { info(m: string): void; error(e: unknown): void };

export type ClaimedEnrolment = {
  id: string;
  courseId: string;
  patientName: string | null;
  patientEmail: string | null;
  patientPhone: string | null;
  aurevaAttempts: number;
};

export type SendPayment = { id: string; months: number; amount: number; providerPaymentId: string | null };

export type SendSteps = {
  /** Atomically claims the row (and counts the attempt); null when it cannot be claimed. */
  claim: () => Promise<ClaimedEnrolment | null>;
  loadCourse: (courseId: string) => Promise<{ aurevaCourseId: string | null; status: string } | null>;
  writePatch: (enrolmentId: string, patch: AurevaPatch) => Promise<void>;
  /** Starts the attempt count again for the next waiting payment. */
  resetAttempts?: (enrolmentId: string) => Promise<void>;
  updateCourseStatus: (courseId: string, status: string) => Promise<void>;
  /**
   * The payment this send is for: the oldest captured one Aureva has not accepted yet, else (a manual resend) the
   * newest captured one, which Aureva recognises by its payment id. Null when the enrolment has no captured payment.
   */
  loadPayment: (enrolmentId: string) => Promise<SendPayment | null>;
  /** Marks the payment accepted by Aureva; answers whether another captured payment still waits. */
  markPaymentSent: (paymentId: string) => Promise<boolean>;
  enrol: typeof enrolAtAureva;
  /** Whether Aureva's address and key are set (default true). When false nothing is claimed. */
  configured?: boolean;
  manual?: boolean;
  now?: () => Date;
  log?: Log;
};

/** The send itself, with every database step injected so it is tested without a database. */
export async function claimAndSend(steps: SendSteps): Promise<'sent' | 'skipped'> {
  // Unconfigured: skip before the claim, so the row stays `pending` (not `failed`) and the job sends it once the
  // configuration is back.
  if (steps.configured === false) return 'skipped';
  const row = await steps.claim();
  if (!row) return 'skipped';
  const now = steps.now ?? (() => new Date());
  const course = await steps.loadCourse(row.courseId);

  const payment = await steps.loadPayment(row.id);

  let result: AurevaResult;
  if (!payment) {
    result = { kind: 'rejected', httpStatus: 0, reason: 'no_payment' };
  } else if (!course?.aurevaCourseId) {
    result = { kind: 'rejected', httpStatus: 0, reason: 'no_course_id' };
  } else if (!row.patientName?.trim() || !row.patientEmail?.trim()) {
    result = { kind: 'rejected', httpStatus: 0, reason: 'no_patient_details' };
  } else {
    result = await steps.enrol({
      name: row.patientName,
      email: row.patientEmail,
      phone: row.patientPhone ? aurevaPhone(row.patientPhone) : null,
      courseId: course.aurevaCourseId,
      months: payment.months,
      amountPaid: Math.round(payment.amount / 100), // paise to rupees, as Aureva asks
      paymentId: payment.providerPaymentId,
    });
  }

  const patch = applyOutcome(row.aurevaAttempts, result, now(), { manual: steps.manual });
  const accepted = result.kind === 'enrolled' || result.kind === 'already_enrolled';
  // A second payment (a renewal taken while the first was still going out) is sent by the retry job next.
  const more = accepted && payment ? await steps.markPaymentSent(payment.id) : false;
  await steps.writePatch(row.id, more ? { ...patch, aurevaStatus: 'pending', aurevaNextAttemptAt: now() } : patch);
  if (more) await steps.resetAttempts?.(row.id);
  if (course && result.kind === 'enrolled' && result.courseStatus && course.status !== 'hidden' && result.courseStatus !== course.status) {
    await steps.updateCourseStatus(row.courseId, result.courseStatus);
  }
  // Ids and outcome only: never the patient's details or the course they bought.
  const reason = 'reason' in result ? result.reason : undefined;
  steps.log?.info(JSON.stringify({ enrolmentId: row.id, kind: result.kind, ...(reason ? { reason } : {}) }));
  return 'sent';
}

/**
 * Sends one paid enrolment to Aureva. The single UPDATE ... RETURNING is the claim: when verify, the webhook
 * and the retry job race, only one gets a row back, so Aureva is called once.
 */
export async function sendEnrolmentToAureva(
  enrolmentId: string,
  opts: { manual?: boolean; log?: Log; enrol?: typeof enrolAtAureva } = {},
): Promise<'sent' | 'skipped'> {
  const conn = db;
  if (!conn) return 'skipped';
  const en = schema.yogaEnrolments;
  const manual = !!opts.manual;
  return claimAndSend({
    configured: aurevaConfigured,
    manual,
    log: opts.log,
    enrol: opts.enrol ?? enrolAtAureva,
    claim: async () => {
      const [row] = await conn
        .update(en)
        .set({ aurevaAttempts: sql`${en.aurevaAttempts} + 1`, aurevaLastAttemptAt: sql`now()` })
        .where(claimWhere(enrolmentId, manual))
        .returning({
          id: en.id,
          courseId: en.courseId,
          patientName: en.patientName,
          patientEmail: en.patientEmail,
          patientPhone: en.patientPhone,
          aurevaAttempts: en.aurevaAttempts,
        });
      return row ?? null;
    },
    loadCourse: async (courseId) => {
      const [c] = await conn
        .select({ aurevaCourseId: schema.yogaCourses.aurevaCourseId, status: schema.yogaCourses.status })
        .from(schema.yogaCourses)
        .where(eq(schema.yogaCourses.id, courseId))
        .limit(1);
      return c ?? null;
    },
    loadPayment: async (enrolmentId) => {
      const pay = schema.yogaPayments;
      const cols = { id: pay.id, months: pay.months, amount: pay.amount, providerPaymentId: pay.providerPaymentId };
      const captured = and(eq(pay.enrolmentId, enrolmentId), eq(pay.status, 'captured'));
      const [unsent] = await conn.select(cols).from(pay).where(and(captured, isNull(pay.aurevaSentAt))).orderBy(asc(pay.capturedAt)).limit(1);
      if (unsent) return unsent;
      const [latest] = await conn.select(cols).from(pay).where(captured).orderBy(desc(pay.capturedAt)).limit(1);
      return latest ?? null;
    },
    markPaymentSent: async (paymentId) => {
      const pay = schema.yogaPayments;
      const [done] = await conn
        .update(pay)
        .set({ aurevaSentAt: sql`coalesce(${pay.aurevaSentAt}, now())`, updatedAt: new Date() })
        .where(eq(pay.id, paymentId))
        .returning({ enrolmentId: pay.enrolmentId });
      if (!done) return false;
      const [waiting] = await conn
        .select({ id: pay.id })
        .from(pay)
        .where(and(eq(pay.enrolmentId, done.enrolmentId), eq(pay.status, 'captured'), isNull(pay.aurevaSentAt)))
        .limit(1);
      return !!waiting;
    },
    resetAttempts: async (id) => {
      await conn.update(en).set({ aurevaAttempts: 0, aurevaLastAttemptAt: null }).where(eq(en.id, id));
    },
    writePatch: async (id, patch) => {
      await conn.update(en).set({ ...patch, updatedAt: new Date() }).where(eq(en.id, id));
    },
    updateCourseStatus: async (courseId, status) => {
      await conn
        .update(schema.yogaCourses)
        .set({ status, updatedAt: new Date() })
        .where(eq(schema.yogaCourses.id, courseId));
      void purgeYogaTag((_o, msg) => opts.log?.info(`storefront purge: ${msg ?? 'failed'}`)); // same `yoga` tag admin course writes purge
    },
  });
}
