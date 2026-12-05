import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFERENCE_KINDS,
  MAX_STORED_DIFFERENCES,
  collectPages,
  isCompletedIstDay,
  isIsoDate,
  istDate,
  istDayWindow,
  latestDueDate,
  previousDate,
  reconcile,
  scheduledRunAt,
  toReport,
  type DbPayment,
  type DbRefund,
  type Difference,
  type GatewayPayment,
  type GatewayRefund,
  type ReconcileInput,
} from './lib/reconcile';

/** 2026-12-04 in IST: 2026-12-03T18:30Z to 2026-12-04T18:30Z. */
const DAY = '2026-12-04';
const W = istDayWindow(DAY);
const at = (offsetSeconds: number) => W.from + offsetSeconds; // unix seconds inside the day
const dateAt = (offsetSeconds: number) => new Date((W.from + offsetSeconds) * 1000);

const gp = (over: Partial<GatewayPayment> = {}): GatewayPayment => ({
  id: 'pay_1',
  orderId: 'order_1',
  amount: 129900,
  currency: 'INR',
  status: 'captured',
  createdAt: at(3600),
  ...over,
});

const dp = (over: Partial<DbPayment> = {}): DbPayment => ({
  id: 'db-pay-1',
  orderId: 'ord-1',
  orderNumber: 'CE-1001',
  providerOrderId: 'order_1',
  providerPaymentId: 'pay_1',
  amount: 129900,
  currency: 'INR',
  status: 'captured',
  capturedAt: dateAt(3610),
  ...over,
});

const gr = (over: Partial<GatewayRefund> = {}): GatewayRefund => ({
  id: 'rfnd_1',
  paymentId: 'pay_1',
  amount: 50000,
  status: 'processed',
  createdAt: at(7200),
  ...over,
});

const dr = (over: Partial<DbRefund> = {}): DbRefund => ({
  id: 'db-rf-1',
  orderId: 'ord-1',
  orderNumber: 'CE-1001',
  providerRefundId: 'rfnd_1',
  providerPaymentId: 'pay_1',
  amount: 50000,
  status: 'processed',
  createdAt: dateAt(7190),
  viaGateway: true,
  ...over,
});

function run(over: Partial<ReconcileInput>) {
  return reconcile({ window: W, gatewayPayments: [], gatewayRefunds: [], dbPayments: [], dbRefunds: [], ...over });
}

const kinds = (ds: Difference[]) => ds.map((d) => d.kind).sort();

// ---------- payments ----------

test('a day where both sides agree has no differences and matching totals', () => {
  const r = run({ gatewayPayments: [gp()], dbPayments: [dp()], gatewayRefunds: [gr()], dbRefunds: [dr()] });
  assert.deepEqual(r.differences, []);
  assert.deepEqual(r.gateway, { payments: 1, capturedAmount: 129900, refunds: 1, refundedAmount: 50000 });
  assert.deepEqual(r.database, r.gateway);
  assert.ok(DIFFERENCE_KINDS.every((k) => r.counts[k] === 0));
});

test('missing_in_db: the gateway captured a payment we have no row for', () => {
  const r = run({ gatewayPayments: [gp({ id: 'pay_x', orderId: 'order_x' })] });
  assert.deepEqual(kinds(r.differences), ['missing_in_db']);
  const [d] = r.differences;
  assert.equal(d!.paymentId, 'pay_x');
  assert.equal(d!.gatewayOrderId, 'order_x');
  assert.equal(d!.gatewayAmount, 129900);
  assert.equal(d!.dbAmount, null);
  assert.equal(r.counts.missing_in_db, 1);
});

test('failed or merely authorized gateway payments with no row are not differences', () => {
  const r = run({
    gatewayPayments: [gp({ id: 'pay_f', status: 'failed' }), gp({ id: 'pay_a', status: 'authorized' })],
  });
  assert.deepEqual(r.differences, []);
  assert.equal(r.gateway.payments, 0);
});

test('a gateway payment that is fully refunded still counts as captured', () => {
  const r = run({ gatewayPayments: [gp({ status: 'refunded' })], dbPayments: [dp()] });
  assert.deepEqual(r.differences, []);
  assert.equal(r.gateway.capturedAmount, 129900);
});

test('lost webhook: row matched on the gateway order id and reported as a status mismatch', () => {
  const r = run({
    gatewayPayments: [gp()],
    dbPayments: [dp({ providerPaymentId: null, status: 'created', capturedAt: null })],
  });
  assert.deepEqual(kinds(r.differences), ['status_mismatch']);
  const [d] = r.differences;
  assert.equal(d!.gatewayStatus, 'captured');
  assert.equal(d!.dbStatus, 'created');
  assert.equal(d!.orderNumber, 'CE-1001');
  assert.match(d!.note ?? '', /gateway order id/);
});

test('a second captured payment on the same gateway order is money we have no record of', () => {
  const r = run({
    gatewayPayments: [gp({ id: 'pay_1' }), gp({ id: 'pay_2', createdAt: at(3700) })],
    dbPayments: [dp()],
  });
  assert.deepEqual(kinds(r.differences), ['missing_in_db']);
  assert.equal(r.differences[0]!.paymentId, 'pay_2');
});

test('amount_mismatch: same payment, different amount or currency', () => {
  const amount = run({ gatewayPayments: [gp({ amount: 100000 })], dbPayments: [dp()] });
  assert.deepEqual(kinds(amount.differences), ['amount_mismatch']);
  assert.equal(amount.differences[0]!.gatewayAmount, 100000);
  assert.equal(amount.differences[0]!.dbAmount, 129900);

  const currency = run({ gatewayPayments: [gp({ currency: 'USD' })], dbPayments: [dp()] });
  assert.deepEqual(kinds(currency.differences), ['amount_mismatch']);
});

test('missing_at_gateway: a row captured that day with no gateway payment', () => {
  const r = run({ dbPayments: [dp({ providerPaymentId: 'pay_ghost' })] });
  assert.deepEqual(kinds(r.differences), ['missing_at_gateway']);
  assert.equal(r.differences[0]!.paymentId, 'pay_ghost');
  assert.equal(r.differences[0]!.note, null);

  const noId = run({ dbPayments: [dp({ providerPaymentId: null })] });
  assert.deepEqual(kinds(noId.differences), ['missing_at_gateway']);
  assert.match(noId.differences[0]!.note ?? '', /no gateway payment id/);
});

test('status_mismatch: we say captured, the gateway says the payment failed', () => {
  const r = run({ gatewayPayments: [gp({ status: 'failed' })], dbPayments: [dp()] });
  assert.deepEqual(kinds(r.differences), ['status_mismatch']);
  assert.equal(r.differences[0]!.gatewayStatus, 'failed');
  assert.equal(r.differences[0]!.dbStatus, 'captured');
});

test('captured just after midnight, created at the gateway the day before: matched by lookup, no difference', () => {
  const lookedUp = gp({ createdAt: W.from - 20 }); // previous day, found by id
  const r = run({ gatewayPayments: [lookedUp], dbPayments: [dp({ capturedAt: dateAt(10) })] });
  assert.deepEqual(r.differences, []);
  assert.equal(r.gateway.payments, 0, 'a looked-up record outside the window is not counted for this day');
  assert.equal(r.database.payments, 1);
});

test('created at the gateway late in the day, captured after midnight: matched by id, no difference', () => {
  const r = run({
    gatewayPayments: [gp({ createdAt: at(86_390) })],
    dbPayments: [dp({ capturedAt: new Date((W.to + 5) * 1000) })],
  });
  assert.deepEqual(r.differences, []);
});

test('gateway payments and rows outside the window are ignored', () => {
  const r = run({
    gatewayPayments: [gp({ id: 'pay_old', orderId: 'order_old', createdAt: W.from - 1 })],
    dbPayments: [dp({ id: 'db-next', providerPaymentId: 'pay_next', capturedAt: new Date(W.to * 1000) })],
  });
  assert.deepEqual(r.differences, []);
});

// ---------- refunds ----------

test('refund_missing_in_db: a refund made at the gateway (e.g. its dashboard) with no row', () => {
  const r = run({ gatewayRefunds: [gr({ id: 'rfnd_dash' })] });
  assert.deepEqual(kinds(r.differences), ['refund_missing_in_db']);
  assert.equal(r.differences[0]!.refundId, 'rfnd_dash');
  assert.equal(r.differences[0]!.paymentId, 'pay_1');
});

test('a failed gateway refund with no row is not a difference', () => {
  const r = run({ gatewayRefunds: [gr({ status: 'failed' })] });
  assert.deepEqual(r.differences, []);
  assert.equal(r.gateway.refunds, 0);
});

test('refund_amount_mismatch: same refund, different amount', () => {
  const r = run({ gatewayRefunds: [gr({ amount: 40000 })], dbRefunds: [dr()] });
  assert.deepEqual(kinds(r.differences), ['refund_amount_mismatch']);
  assert.equal(r.differences[0]!.gatewayAmount, 40000);
  assert.equal(r.differences[0]!.dbAmount, 50000);
});

test('unlinked pending row (gateway call errored) is matched on payment and amount', () => {
  const r = run({
    gatewayRefunds: [gr()],
    dbRefunds: [dr({ providerRefundId: null, status: 'pending' })],
  });
  assert.deepEqual(kinds(r.differences), ['refund_status_mismatch']);
  assert.equal(r.differences[0]!.gatewayStatus, 'processed');
  assert.equal(r.differences[0]!.dbStatus, 'pending');
  assert.match(r.differences[0]!.note ?? '', /refund id not recorded/);
});

test('refund statuses: gateway pending vs our processed is normal; gateway failed vs processed is not', () => {
  const settling = run({ gatewayRefunds: [gr({ status: 'pending' })], dbRefunds: [dr()] });
  assert.deepEqual(settling.differences, []);

  const failed = run({ gatewayRefunds: [gr({ status: 'failed' })], dbRefunds: [dr()] });
  assert.deepEqual(kinds(failed.differences), ['refund_status_mismatch']);
});

test('refund_missing_at_gateway: an online refund row that never reached the gateway', () => {
  const r = run({ dbRefunds: [dr({ providerRefundId: null, status: 'pending' })] });
  assert.deepEqual(kinds(r.differences), ['refund_missing_at_gateway']);
  assert.match(r.differences[0]!.note ?? '', /never succeeded/);

  const unknownId = run({ dbRefunds: [dr({ providerRefundId: 'rfnd_ghost' })] });
  assert.deepEqual(kinds(unknownId.differences), ['refund_missing_at_gateway']);
});

test('cash-on-delivery refunds and failed rows are not compared with the gateway', () => {
  const r = run({
    dbRefunds: [
      dr({ id: 'cod', providerRefundId: null, providerPaymentId: null, viaGateway: false }),
      dr({ id: 'failed', providerRefundId: null, status: 'failed' }),
    ],
  });
  assert.deepEqual(r.differences, []);
  assert.equal(r.database.refunds, 0);
});

test('each difference type is counted', () => {
  const r = run({
    gatewayPayments: [
      gp({ id: 'pay_missing', orderId: 'order_missing' }),
      gp({ id: 'pay_amt', orderId: 'order_amt', amount: 1 }),
      gp({ id: 'pay_failed', orderId: 'order_failed', status: 'failed' }),
    ],
    dbPayments: [
      dp({ id: 'a', providerPaymentId: 'pay_amt', providerOrderId: 'order_amt' }),
      dp({ id: 'b', providerPaymentId: 'pay_failed', providerOrderId: 'order_failed' }),
      dp({ id: 'c', providerPaymentId: 'pay_ghost', providerOrderId: 'order_ghost' }),
    ],
    gatewayRefunds: [
      gr({ id: 'rfnd_dash' }),
      gr({ id: 'rfnd_amt', amount: 1 }),
      gr({ id: 'rfnd_fail', status: 'failed' }),
    ],
    dbRefunds: [
      dr({ id: 'r1', providerRefundId: 'rfnd_amt' }),
      dr({ id: 'r2', providerRefundId: 'rfnd_fail' }),
      dr({ id: 'r3', providerRefundId: null, status: 'pending', amount: 777 }),
    ],
  });
  assert.deepEqual(r.counts, {
    missing_in_db: 1,
    missing_at_gateway: 1,
    amount_mismatch: 1,
    status_mismatch: 1,
    refund_missing_in_db: 1,
    refund_missing_at_gateway: 1,
    refund_amount_mismatch: 1,
    refund_status_mismatch: 1,
  });
});

// ---------- report ----------

test('toReport caps stored differences but keeps the full count', () => {
  const many = Array.from({ length: MAX_STORED_DIFFERENCES + 5 }, (_, i) =>
    gp({ id: `pay_${i}`, orderId: `order_${i}` }),
  );
  const result = run({ gatewayPayments: many });
  const report = toReport(DAY, W, result, new Date('2026-12-05T00:00:00Z'));
  assert.equal(report.totalDifferences, MAX_STORED_DIFFERENCES + 5);
  assert.equal(report.differences.length, MAX_STORED_DIFFERENCES);
  assert.equal(report.truncated, true);
  assert.equal(report.counts.missing_in_db, MAX_STORED_DIFFERENCES + 5);
  assert.equal(report.from, '2026-12-03T18:30:00.000Z');
  assert.equal(report.to, '2026-12-04T18:30:00.000Z');
  assert.equal(report.generatedAt, '2026-12-05T00:00:00.000Z');
});

test('reports carry no customer contact fields', () => {
  const r = run({ gatewayPayments: [gp({ id: 'pay_x', orderId: 'order_x' })] });
  const keys = Object.keys(r.differences[0]!).sort();
  assert.deepEqual(keys, [
    'dbAmount',
    'dbStatus',
    'gatewayAmount',
    'gatewayOrderId',
    'gatewayStatus',
    'kind',
    'note',
    'orderId',
    'orderNumber',
    'paymentId',
    'refundId',
  ]);
});

// ---------- IST days ----------

test('istDayWindow is IST midnight to midnight', () => {
  assert.equal(new Date(W.from * 1000).toISOString(), '2026-12-03T18:30:00.000Z');
  assert.equal(W.to - W.from, 86_400);
});

test('istDate and previousDate', () => {
  assert.equal(istDate(new Date('2026-12-04T18:29:59Z')), '2026-12-04');
  assert.equal(istDate(new Date('2026-12-04T18:30:00Z')), '2026-12-05');
  assert.equal(previousDate('2026-03-01'), '2026-02-28');
  assert.equal(previousDate('2026-01-01'), '2025-12-31');
});

test('latestDueDate: the previous IST day becomes due at 02:30 IST', () => {
  // 02:29 IST on 5 Dec → 4 Dec is not yet due, 3 Dec is.
  assert.equal(latestDueDate(new Date('2026-12-04T20:59:00Z')), '2026-12-03');
  // 02:30 IST on 5 Dec → 4 Dec is due.
  assert.equal(latestDueDate(new Date('2026-12-04T21:00:00Z')), '2026-12-04');
  assert.equal(latestDueDate(new Date('2026-12-05T17:00:00Z')), '2026-12-04');
  assert.equal(scheduledRunAt('2026-12-04').toISOString(), '2026-12-04T21:00:00.000Z');
});

test('isIsoDate and isCompletedIstDay', () => {
  assert.equal(isIsoDate('2026-12-04'), true);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('2026-1-4'), false);
  assert.equal(isIsoDate('2026-12-04T00:00'), false);
  const now = new Date('2026-12-05T06:00:00Z'); // 11:30 IST on 5 Dec
  assert.equal(isCompletedIstDay('2026-12-04', now), true);
  assert.equal(isCompletedIstDay('2026-12-05', now), false, 'today is not over');
  assert.equal(isCompletedIstDay('2026-12-06', now), false);
});

// ---------- paging ----------

test('collectPages reads skip/count pages until a short page', async () => {
  const all = Array.from({ length: 250 }, (_, i) => i);
  const calls: [number, number][] = [];
  const out = await collectPages(async (skip, count) => {
    calls.push([skip, count]);
    return all.slice(skip, skip + count);
  });
  assert.equal(out.length, 250);
  assert.deepEqual(calls, [
    [0, 100],
    [100, 100],
    [200, 100],
  ]);
});

test('collectPages asks for one more page after an exactly full one, and refuses an endless list', async () => {
  const calls: number[] = [];
  const out = await collectPages(async (skip, count) => {
    calls.push(skip);
    return skip === 0 ? Array.from({ length: count }, () => 1) : [];
  });
  assert.equal(out.length, 100);
  assert.deepEqual(calls, [0, 100]);

  await assert.rejects(
    collectPages(async (_skip, count) => Array.from({ length: count }, () => 1), { maxPages: 3 }),
    /too_many_pages/,
  );
});
