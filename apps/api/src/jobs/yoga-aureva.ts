import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { aurevaConfigured } from '../lib/aureva';
import { isMissingTable } from '../lib/yoga-payments';
import { sendEnrolmentToAureva } from '../lib/yoga-aureva';
import type { JobLogger } from './index';

const EVERY_MS = 60_000;
const INITIAL_DELAY_MS = 20_000;
const BATCH = 20;

/** Paid enrolments whose next Aureva attempt is due (database clock). Every row it selects passes the automatic claim. */
export const dueWhere = and(
  eq(schema.yogaEnrolments.status, 'active'),
  eq(schema.yogaEnrolments.aurevaStatus, 'pending'),
  lte(schema.yogaEnrolments.aurevaNextAttemptAt, sql`now()`),
)!;

/**
 * Re-sends pending Aureva enrolments. Not a locked interval: network calls must not sit inside a
 * transaction. `sendEnrolmentToAureva` claims each row atomically, so two instances are safe.
 * Logs enrolment ids only, never patient details.
 */
export function startYogaAurevaRetry(log: JobLogger): void {
  if (!db) return;
  const conn = db;
  let running = false;

  const tick = async () => {
    if (running || !aurevaConfigured) return; // a slow run is never overlapped on the same instance
    running = true;
    try {
      const en = schema.yogaEnrolments;
      const due = await conn.select({ id: en.id }).from(en).where(dueWhere).orderBy(asc(en.aurevaNextAttemptAt)).limit(BATCH);
      let sent = 0;
      for (const { id } of due) {
        try {
          if ((await sendEnrolmentToAureva(id, { log })) === 'sent') sent += 1;
        } catch (err) {
          if (isMissingTable(err)) throw err;
          log.error(new Error(`yoga aureva retry failed for enrolment ${id}`)); // ids only; one failure never stops the batch
        }
      }
      if (due.length) log.info(`yoga aureva retry: ${sent}/${due.length} sent`);
    } catch (err) {
      if (!isMissingTable(err)) log.error(err);
    } finally {
      running = false;
    }
  };

  const start = setTimeout(() => {
    void tick();
    const timer = setInterval(() => void tick(), EVERY_MS);
    timer.unref?.();
  }, INITIAL_DELAY_MS);
  start.unref?.();
}
