import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import { razorpayConfigured } from '../lib/razorpay';
import { isCompletedIstDay, istDate, previousDate, type ReconciliationReport } from '../lib/reconcile';
import { getStoredReconciliation, runReconciliation } from '../jobs/reconcile-payments';

/**
 * Payment reconciliation report: gateway vs database differences per day (BRF-06).
 * Contract: docs/store-operations.md §6. Registered inside adminRoutes, so every route here must
 * pass perm('<permission>'). Both routes are report.read: they only read the gateway and store
 * the comparison; nothing about an order or a payment changes.
 *
 * Response: { date, configured, report } — `configured` is false (and `report` null unless one
 * was stored earlier) when Razorpay is not set up, so the admin can say so instead of erroring.
 */

/** How far back a day can be reconciled; matches the reports' 366-day range. */
const MAX_DAYS_BACK = 366;

function validDate(date: string, now: Date): boolean {
  if (!isCompletedIstDay(date, now)) return false;
  const oldest = new Date(now.getTime() - MAX_DAYS_BACK * 24 * 60 * 60 * 1000);
  return date >= istDate(oldest);
}

const dateSchema = z.string().trim().max(10);

interface ReconciliationResponse {
  date: string;
  configured: boolean;
  report: ReconciliationReport | null;
}

/** Gateway trouble is a 502 with no detail; anything else is a real 500. */
function isGatewayError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.message.startsWith('razorpay') || err.name === 'TimeoutError' || err.name === 'AbortError';
}

async function runOrReply(
  reply: FastifyReply,
  date: string,
  run: () => ReturnType<typeof runReconciliation>,
): Promise<ReconciliationResponse | FastifyReply> {
  try {
    const outcome = await run();
    if (outcome.status === 'busy') return reply.code(409).send({ error: 'reconciliation_running' });
    if (outcome.status === 'not_configured') return { date, configured: false, report: null };
    return { date, configured: true, report: outcome.report };
  } catch (err) {
    if (!isGatewayError(err)) throw err;
    reply.log.error({ err }, 'payment reconciliation: gateway error');
    return reply.code(502).send({ error: 'gateway_error' });
  }
}

export async function reconciliationAdminRoutes(app: FastifyInstance) {
  // The stored report for a day (default: yesterday, IST), or a fresh run when none is stored.
  app.get('/v1/admin/reconciliation', perm('report.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const now = new Date();
    const query = z.object({ date: dateSchema.optional() }).safeParse(req.query);
    const date = query.success ? (query.data.date ?? previousDate(istDate(now))) : '';
    if (!validDate(date, now)) return reply.code(400).send({ error: 'invalid_date' });

    const stored = await getStoredReconciliation(date);
    if (stored) return { date, configured: razorpayConfigured, report: stored } satisfies ReconciliationResponse;
    if (!razorpayConfigured) return { date, configured: false, report: null } satisfies ReconciliationResponse;
    // Another request may have stored it in the meantime; any stored report is good enough here.
    return runOrReply(reply, date, () => runReconciliation(date, { skipIfStoredSince: new Date(0) }));
  });

  // Run it again now, replacing the stored report. Audited with the counts it produced.
  app.post('/v1/admin/reconciliation/run', perm('report.read'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z.object({ date: dateSchema }).safeParse(req.body);
    if (!body.success || !validDate(body.data.date, new Date())) {
      return reply.code(400).send({ error: 'invalid_date' });
    }
    if (!razorpayConfigured) return reply.code(503).send({ error: 'gateway_not_configured' });
    const date = body.data.date;

    return runOrReply(reply, date, () =>
      runReconciliation(date, {
        onStored: (tx, report) =>
          auditInTx(tx, req, {
            action: 'reconciliation.run',
            entityType: 'reconciliation',
            entityId: date,
            changes: { counts: report.counts, totalDifferences: report.totalDifferences },
          }),
      }),
    );
  });
}
