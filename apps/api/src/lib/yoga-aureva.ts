/**
 * Sending a paid yoga enrolment to Aureva Yoga. The pure rules (retry schedule, phone format, how an Aureva answer
 * becomes columns on the enrolment row, `canClaim`) live in ./yoga-aureva-rules and are re-exported here. This file
 * adds `claimWhere` (the SQL claim), `claimAndSend`, whose database steps are injected (unit-tested in
 * src/yoga-aureva.test.ts), and `sendEnrolmentToAureva`, which runs the SQL claim and the writes and calls Aureva.
 * Patient details are never logged here.
 */
import { and, eq, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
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

export type SendSteps = {
  /** Atomically claims the row (and counts the attempt); null when it cannot be claimed. */
  claim: () => Promise<ClaimedEnrolment | null>;
  loadCourse: (courseId: string) => Promise<{ aurevaCourseId: string | null; status: string } | null>;
  writePatch: (enrolmentId: string, patch: AurevaPatch) => Promise<void>;
  updateCourseStatus: (courseId: string, status: string) => Promise<void>;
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

  let result: AurevaResult;
  if (!course?.aurevaCourseId) {
    result = { kind: 'rejected', httpStatus: 0, reason: 'no_course_id' };
  } else if (!row.patientName?.trim() || !row.patientEmail?.trim()) {
    result = { kind: 'rejected', httpStatus: 0, reason: 'no_patient_details' };
  } else {
    result = await steps.enrol({
      name: row.patientName,
      email: row.patientEmail,
      phone: row.patientPhone ? aurevaPhone(row.patientPhone) : null,
      courseId: course.aurevaCourseId,
    });
  }

  await steps.writePatch(row.id, applyOutcome(row.aurevaAttempts, result, now(), { manual: steps.manual }));
  if (course && result.kind === 'enrolled' && course.status !== 'hidden' && result.courseStatus !== course.status) {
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
