import { sql } from 'drizzle-orm';
import { db } from '@store/db';
import type { DbTx } from '../lib/inventory';
import type { JobLogger } from './index';

/**
 * Run `work` on an interval, on at most one API instance at a time.
 *
 * Each run is one transaction that first takes `pg_try_advisory_xact_lock(hashtext(name))`; an
 * instance that cannot get it skips the run. The transaction-scoped lock (rather than
 * pg_try_advisory_lock) is deliberate: the API talks to Postgres through a transaction-mode
 * pooler, where a session lock can be taken on one backend and "released" on another. It is
 * released when the run commits or fails. A no-op when the database is not configured.
 */
export function startLockedInterval(opts: {
  name: string;
  everyMs: number;
  initialDelayMs: number;
  log: JobLogger;
  /** Does one run inside the locked transaction; returns a line to log, or null when idle. */
  work: (tx: DbTx) => Promise<string | null>;
}): void {
  if (!db) return;
  let running = false;

  const tick = async () => {
    if (running) return; // a slow run is never overlapped on the same instance
    running = true;
    try {
      const message = await db.transaction(async (tx) => {
        const rows = (await tx.execute(
          sql`select pg_try_advisory_xact_lock(hashtext(${opts.name})) as ok`,
        )) as unknown as { ok: boolean }[];
        if (!rows[0]?.ok) return null;
        return opts.work(tx);
      });
      if (message) opts.log.info(message);
    } catch (err) {
      opts.log.error(err);
    } finally {
      running = false;
    }
  };

  const start = setTimeout(() => {
    void tick();
    const timer = setInterval(() => void tick(), opts.everyMs);
    timer.unref?.(); // never hold the process open on a job alone
  }, opts.initialDelayMs);
  start.unref?.();
}
