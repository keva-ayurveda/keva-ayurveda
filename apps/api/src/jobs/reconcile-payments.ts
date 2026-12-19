import { and, eq, gte, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { JobLogger } from './index';
import type { DbTx } from '../lib/inventory';
import {
  listPaymentsPage,
  listRefundsPage,
  lookupGatewayPayment,
  lookupGatewayRefund,
  razorpayConfigured,
} from '../lib/razorpay';
import {
  collectPages,
  istDayWindow,
  latestDueDate,
  reconcile,
  scheduledRunAt,
  toReport,
  type DbPayment,
  type DbRefund,
  type GatewayPayment,
  type GatewayRefund,
  type ReconciliationReport,
} from '../lib/reconcile';
import { yogaPaymentsForReconcile } from '../lib/yoga-payments'; // yoga (client module, see YOGA.md)
import { consultationPaymentsForReconcile } from '../lib/consultation-payments'; // consultation (client module, see CONSULTATION.md)

/**
 * Nightly payment reconciliation (BRF-06): at 02:30 IST, compare the gateway's payments and
 * refunds for the previous IST day with the `payments` and `refunds` tables (lib/reconcile.ts)
 * and store the report in `settings` under `reconciliation:<YYYY-MM-DD>`. The admin route
 * (routes/admin-reconciliation.ts) reads the stored report or runs one on demand through
 * `runReconciliation`.
 *
 * One run at a time across every API instance: the run holds a transaction-scoped advisory
 * lock (pg_try_advisory_xact_lock — a session lock is unsafe behind the transaction pooler,
 * where lock and unlock can land on different server connections). The transaction stays open
 * while the gateway is read; that is a few requests a night, each with a 20 s timeout.
 *
 * Logs carry the date and a difference count only — never ids, amounts or customer data.
 */

export const reconciliationSettingsKey = (date: string) => `reconciliation:${date}`;

/** Gateway records looked up one by one per run, for database rows outside the listed window. */
const MAX_LOOKUPS = 50;

const TICK_MS = 10 * 60 * 1000;
const FIRST_TICK_MS = 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;

const CAPTURED: string[] = ['captured', 'refunded'];
const unique = <T>(xs: T[]) => [...new Set(xs)];

export async function getStoredReconciliation(date: string): Promise<ReconciliationReport | null> {
  if (!db) return null;
  const [row] = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, reconciliationSettingsKey(date)))
    .limit(1);
  return (row?.value as ReconciliationReport | undefined) ?? null;
}

/** Read both sides for one IST day and compare them. Gateway first, then only the rows it needs. */
async function buildReport(tx: DbTx, date: string): Promise<ReconciliationReport> {
  const window = istDayWindow(date);
  const start = new Date(window.from * 1000);
  const end = new Date(window.to * 1000);

  const [gatewayPayments, gatewayRefunds] = await Promise.all([
    collectPages((skip, count) => listPaymentsPage(window, skip, count)),
    collectPages((skip, count) => listRefundsPage(window, skip, count)),
  ]);

  // Payments captured that day, plus every row a gateway payment of that day points at.
  const paymentScope: (SQL | undefined)[] = [
    and(gte(schema.payments.capturedAt, start), lt(schema.payments.capturedAt, end)),
  ];
  const gatewayPaymentIds = unique(gatewayPayments.map((p) => p.id));
  const gatewayOrderIds = unique(gatewayPayments.map((p) => p.orderId).filter((id): id is string => !!id));
  if (gatewayPaymentIds.length) paymentScope.push(inArray(schema.payments.providerPaymentId, gatewayPaymentIds));
  if (gatewayOrderIds.length) paymentScope.push(inArray(schema.payments.providerOrderId, gatewayOrderIds));

  const paymentRows: DbPayment[] = await tx
    .select({
      id: schema.payments.id,
      orderId: schema.payments.orderId,
      orderNumber: schema.orders.orderNumber,
      providerOrderId: schema.payments.providerOrderId,
      providerPaymentId: schema.payments.providerPaymentId,
      amount: schema.payments.amount,
      currency: schema.payments.currency,
      status: schema.payments.status,
      capturedAt: schema.payments.capturedAt,
    })
    .from(schema.payments)
    .leftJoin(schema.orders, eq(schema.orders.id, schema.payments.orderId))
    .where(and(eq(schema.payments.provider, 'razorpay'), or(...paymentScope)));
  paymentRows.push(...(await yogaPaymentsForReconcile(start, end, gatewayOrderIds))); // yoga (client module, see YOGA.md)
  paymentRows.push(...(await consultationPaymentsForReconcile(start, end, gatewayOrderIds))); // consultation (client module, see CONSULTATION.md)

  // Refunds created that day, plus rows a gateway refund points at: by refund id, or (for a
  // refund whose gateway call errored and never stored an id) by the payment it is against.
  const refundScope: (SQL | undefined)[] = [
    and(gte(schema.refunds.createdAt, start), lt(schema.refunds.createdAt, end)),
  ];
  const gatewayRefundIds = unique(gatewayRefunds.map((r) => r.id));
  const refundPaymentIds = unique(gatewayRefunds.map((r) => r.paymentId));
  if (gatewayRefundIds.length) refundScope.push(inArray(schema.refunds.providerRefundId, gatewayRefundIds));
  if (refundPaymentIds.length) {
    refundScope.push(
      and(isNull(schema.refunds.providerRefundId), inArray(schema.payments.providerPaymentId, refundPaymentIds)),
    );
  }

  const refundRows = await tx
    .select({
      id: schema.refunds.id,
      orderId: schema.refunds.orderId,
      orderNumber: schema.orders.orderNumber,
      paymentMethod: schema.orders.paymentMethod,
      providerRefundId: schema.refunds.providerRefundId,
      providerPaymentId: schema.payments.providerPaymentId,
      amount: schema.refunds.amount,
      status: schema.refunds.status,
      createdAt: schema.refunds.createdAt,
    })
    .from(schema.refunds)
    .leftJoin(schema.payments, eq(schema.payments.id, schema.refunds.paymentId))
    .leftJoin(schema.orders, eq(schema.orders.id, schema.refunds.orderId))
    .where(or(...refundScope));
  const dbRefunds: DbRefund[] = refundRows.map(({ paymentMethod, ...r }) => ({
    ...r,
    viaGateway: paymentMethod === 'prepaid' && !!r.providerPaymentId,
  }));

  // A row captured just after midnight can belong to a gateway payment created just before it
  // (and so listed under the previous day). Look those up by id rather than call them missing.
  const listedPayments = new Set(gatewayPaymentIds);
  const extraPayments: GatewayPayment[] = [];
  const paymentLookups = paymentRows
    .filter(
      (r) =>
        !!r.providerPaymentId &&
        !listedPayments.has(r.providerPaymentId) &&
        CAPTURED.includes(r.status) &&
        !!r.capturedAt &&
        r.capturedAt >= start &&
        r.capturedAt < end,
    )
    .slice(0, MAX_LOOKUPS);
  for (const r of paymentLookups) {
    const found = await lookupGatewayPayment(r.providerPaymentId!);
    if (found) extraPayments.push(found);
  }

  const listedRefunds = new Set(gatewayRefundIds);
  const extraRefunds: GatewayRefund[] = [];
  const refundLookups = dbRefunds
    .filter(
      (r) =>
        r.viaGateway &&
        !!r.providerRefundId &&
        !listedRefunds.has(r.providerRefundId) &&
        r.createdAt >= start &&
        r.createdAt < end,
    )
    .slice(0, MAX_LOOKUPS);
  for (const r of refundLookups) {
    const found = await lookupGatewayRefund(r.providerRefundId!);
    if (found) extraRefunds.push(found);
  }

  const result = reconcile({
    window,
    gatewayPayments: [...gatewayPayments, ...extraPayments],
    gatewayRefunds: [...gatewayRefunds, ...extraRefunds],
    dbPayments: paymentRows,
    dbRefunds,
  });
  return toReport(date, window, result, new Date());
}

export type RunOutcome =
  | { status: 'done'; report: ReconciliationReport }
  /** A report generated at or after `skipIfStoredSince` already exists; returned as is. */
  | { status: 'stored'; report: ReconciliationReport }
  /** Another run holds the lock. */
  | { status: 'busy' }
  | { status: 'not_configured' };

/**
 * Reconcile one IST day and store the report. Throws on gateway or database errors (gateway
 * errors carry `razorpay_…: <status>` only), leaving any earlier stored report untouched.
 */
export async function runReconciliation(
  date: string,
  opts: {
    /** Skip the gateway when a report generated at or after this time is stored. */
    skipIfStoredSince?: Date;
    /** Runs in the same transaction after the report is stored, e.g. the admin audit row. */
    onStored?: (tx: DbTx, report: ReconciliationReport) => Promise<void>;
  } = {},
): Promise<RunOutcome> {
  if (!db || !razorpayConfigured) return { status: 'not_configured' };
  const key = reconciliationSettingsKey(date);

  return db.transaction(async (tx): Promise<RunOutcome> => {
    const lock = (await tx.execute(
      sql`select pg_try_advisory_xact_lock(hashtext('store:payment-reconciliation')) as locked`,
    )) as unknown as { locked: boolean }[];
    if (!lock[0]?.locked) return { status: 'busy' };

    if (opts.skipIfStoredSince) {
      const [row] = await tx.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
      const stored = row?.value as ReconciliationReport | undefined;
      if (stored && Date.parse(stored.generatedAt) >= opts.skipIfStoredSince.getTime()) {
        return { status: 'stored', report: stored };
      }
    }

    const report = await buildReport(tx, date);
    const now = new Date();
    await tx
      .insert(schema.settings)
      .values({ key, value: report, updatedAt: now })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: report, updatedAt: now } });
    await opts.onStored?.(tx, report);
    return { status: 'done', report };
  });
}

/**
 * Checks every 10 minutes whether the latest due day (the previous IST day, from 02:30 IST) has
 * a final report, and runs it if not. Polling instead of one timer per night means a restart or
 * deploy at 02:30 still gets the run, a few minutes later. A report someone ran on demand before
 * 02:30 is re-run, so the stored one reflects the settled day. No-op without Razorpay.
 */
export function startPaymentReconciliation(log: JobLogger): void {
  if (!db || !razorpayConfigured) return;
  let lastDone: string | null = null;
  let retryAt = 0;
  let running = false;

  const tick = async () => {
    if (running || Date.now() < retryAt) return;
    const date = latestDueDate(new Date());
    if (date === lastDone) return;
    running = true;
    try {
      const outcome = await runReconciliation(date, { skipIfStoredSince: scheduledRunAt(date) });
      if (outcome.status === 'done') {
        log.info(`payment reconciliation ${date}: ${outcome.report.totalDifferences} difference(s)`);
        lastDone = date;
      } else if (outcome.status === 'stored') {
        lastDone = date;
      }
      // 'busy': another instance is running it; the next tick finds its stored report.
    } catch (err) {
      log.error(err);
      retryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
    } finally {
      running = false;
    }
  };

  setTimeout(() => void tick(), FIRST_TICK_MS).unref?.();
  setInterval(() => void tick(), TICK_MS).unref?.();
  log.info('payment reconciliation: nightly at 02:30 IST');
}
