import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  ORDER_REUSE_MS,
  decideConfirm,
  decidePay,
  decideRefund,
  isMissingTable,
  reconcileScope,
  toDbPayment,
  tokenOpens,
} from './lib/consultation-payments';
import { fetchOrderPayments } from './lib/consultation-razorpay';
import { newToken } from './lib/consultation';
import { reconcile } from './lib/reconcile';

const NOW = new Date('2026-12-19T10:00:00Z');
const FEE = 40000;
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
const createdRow = (over: Partial<{ status: string; amount: number; createdAt: Date }> = {}) => ({
  status: 'created',
  amount: FEE,
  createdAt: minutesAgo(5),
  ...over,
});

// ---- decidePay (Review Focus 1 and 4; final review F2) ----
// The gateway argument is the list of payments Razorpay has on the earlier order (null: not asked).

const paid = [{ status: 'captured' }];
const none: { status: string }[] = [];
const failedOnly = [{ status: 'failed' }];

test('decidePay: a payment captured at the gateway on the earlier order is confirmed, never charged again', () => {
  assert.equal(decidePay(createdRow(), paid, FEE, NOW), 'confirm_prior');
  // even when the order is old or at an old fee, and beside a failed attempt
  assert.equal(
    decidePay(createdRow({ createdAt: minutesAgo(60), amount: 50000 }), [{ status: 'failed' }, ...paid], FEE, NOW),
    'confirm_prior',
  );
});
test('decidePay: created, same amount, 5 minutes old is reused', () => {
  assert.equal(decidePay(createdRow(), none, FEE, NOW), 'reuse');
});
test('decidePay: created, same amount, 16 minutes old, no payment on it, gets a new order', () => {
  assert.equal(decidePay(createdRow({ createdAt: minutesAgo(16) }), none, FEE, NOW), 'new_order');
});
test('decidePay: created at another amount (fee changed), no payment on it, gets a new order at the current fee', () => {
  assert.equal(decidePay(createdRow({ amount: 50000 }), none, FEE, NOW), 'new_order');
});
test('decidePay: a failed earlier order whose payments all failed gets a new order', () => {
  assert.equal(decidePay(createdRow({ status: 'failed' }), failedOnly, FEE, NOW), 'new_order');
  assert.equal(decidePay(createdRow({ createdAt: minutesAgo(60) }), failedOnly, FEE, NOW), 'new_order');
});
test('decidePay: no earlier order gets a new order', () => {
  assert.equal(decidePay(null, null, FEE, NOW), 'new_order');
});
test('decidePay: not asked (null) reuses a young order and never confirms', () => {
  assert.equal(decidePay(createdRow(), null, FEE, NOW), 'reuse');
  assert.equal(decidePay(createdRow({ createdAt: minutesAgo(16) }), null, FEE, NOW), 'new_order');
});
test('decidePay: the reuse window ends exactly at ORDER_REUSE_MS', () => {
  const edge = new Date(NOW.getTime() - ORDER_REUSE_MS);
  assert.equal(decidePay(createdRow({ createdAt: edge }), none, FEE, NOW), 'new_order');
  const inside = new Date(NOW.getTime() - ORDER_REUSE_MS + 1000);
  assert.equal(decidePay(createdRow({ createdAt: inside }), none, FEE, NOW), 'reuse');
});
test('decidePay: an order dated in the future (clock skew) is not reused', () => {
  assert.equal(decidePay(createdRow({ createdAt: new Date(NOW.getTime() + 60_000) }), none, FEE, NOW), 'new_order');
});
test('decidePay: any payment on the earlier order that is not failed reuses that order, whatever its age or fee', () => {
  const old = createdRow({ createdAt: minutesAgo(60), amount: 50000 });
  for (const status of ['authorized', 'created', 'refunded', 'something_new']) {
    assert.equal(decidePay(old, [{ status }], FEE, NOW), 'reuse', status);
    assert.equal(decidePay({ ...old, status: 'failed' }, [{ status: 'failed' }, { status }], FEE, NOW), 'reuse', status);
  }
});

// ---- decideConfirm (Review Focus 2) ----

const row = { status: 'created', amount: FEE, currency: 'INR' };

test('decideConfirm: an already captured row is a no-op (webhook replay, verify after webhook)', () => {
  assert.equal(decideConfirm({ ...row, status: 'captured' }, { amount: FEE, currency: 'INR' }), 'noop');
});
test('decideConfirm: a different amount is a mismatch', () => {
  assert.equal(decideConfirm(row, { amount: 50000, currency: 'INR' }), 'mismatch');
});
test('decideConfirm: a different currency is a mismatch', () => {
  assert.equal(decideConfirm(row, { amount: FEE, currency: 'USD' }), 'mismatch');
});
test('decideConfirm: created and equal confirms (currency case-insensitive)', () => {
  assert.equal(decideConfirm(row, { amount: FEE, currency: 'INR' }), 'confirm');
  assert.equal(decideConfirm(row, { amount: FEE, currency: 'inr' }), 'confirm');
});
test('decideConfirm: an undefined amount confirms', () => {
  assert.equal(decideConfirm(row, {}), 'confirm');
});
test('decideConfirm: an order made at the old fee confirms at its own amount (Review Focus 4)', () => {
  assert.equal(decideConfirm({ ...row, amount: 50000 }, { amount: 50000, currency: 'INR' }), 'confirm');
});
test('decideConfirm: a failed attempt that is later paid is confirmed; a refunded row stays refunded (no-op)', () => {
  assert.equal(decideConfirm({ ...row, status: 'failed' }, { amount: FEE, currency: 'INR' }), 'confirm');
  assert.equal(decideConfirm({ ...row, status: 'refunded' }, { amount: FEE, currency: 'INR' }), 'noop');
});

// ---- decideRefund (final review F1) ----

test('decideRefund: a refund of the whole amount (or more) is full', () => {
  assert.equal(decideRefund(FEE, FEE), 'full');
  assert.equal(decideRefund(FEE, FEE + 1), 'full');
});
test('decideRefund: a refund of less than the row amount is partial', () => {
  assert.equal(decideRefund(FEE, FEE - 1), 'partial');
  assert.equal(decideRefund(FEE, 100), 'partial');
});
test('decideRefund: an unknown or unusable amount counts as full (the row is marked refunded, as before)', () => {
  assert.equal(decideRefund(FEE, undefined), 'full');
  assert.equal(decideRefund(FEE, null), 'full');
  assert.equal(decideRefund(FEE, '40000'), 'full');
  assert.equal(decideRefund(FEE, Number.NaN), 'full');
  assert.equal(decideRefund(FEE, 0), 'full');
  assert.equal(decideRefund(FEE, -5), 'full');
});

// ---- retry token ----

test('tokenOpens: the token handed out by pay opens its row; anything else does not', () => {
  const { token, hash } = newToken();
  assert.equal(tokenOpens({ tokenHash: hash }, token), true);
  assert.equal(tokenOpens({ tokenHash: hash }, newToken().token), false);
  assert.equal(tokenOpens({ tokenHash: hash }, ''), false);
  assert.equal(tokenOpens(null, token), false);
});

// ---- missing table ----

test('isMissingTable: 42P01 directly or under cause; nothing else', () => {
  assert.equal(isMissingTable({ code: '42P01' }), true);
  assert.equal(isMissingTable({ cause: { code: '42P01' } }), true);
  assert.equal(isMissingTable({ code: '23505' }), false);
  assert.equal(isMissingTable(new Error('boom')), false);
  assert.equal(isMissingTable(null), false);
});

// ---- reconciliation ----

const pg = new PgDialect();
const DAY_START = new Date('2026-12-18T18:30:00Z');
const DAY_END = new Date('2026-12-19T18:30:00Z');

test('reconcileScope: an empty id list gives the time window only, with no in clause', () => {
  const q = pg.sqlToQuery(reconcileScope(DAY_START, DAY_END, [])!);
  assert.doesNotMatch(q.sql, / in /i);
  assert.match(q.sql, /"created_at"/);
  assert.match(q.sql, /"captured_at"/);
  assert.doesNotMatch(q.sql, /"updated_at"/);
});
test('reconcileScope: gateway order ids add the provider order id match, de-duplicated', () => {
  const q = pg.sqlToQuery(reconcileScope(DAY_START, DAY_END, ['order_A', 'order_B', 'order_A'])!);
  assert.match(q.sql, /"provider_order_id" in \(\$\d+, \$\d+\)/i);
  assert.equal(q.params.filter((p) => p === 'order_A').length, 1);
  assert.ok(q.params.includes('order_B'));
});

const dbRow = {
  id: 'pay-1',
  appointmentId: '1234abcd-0000-4000-8000-000000000000',
  providerOrderId: 'order_X',
  providerPaymentId: 'pay_X',
  amount: FEE,
  currency: 'INR',
  status: 'captured',
  capturedAt: new Date('2026-12-19T05:00:00Z') as Date | null,
};

test('toDbPayment: labelled CONSULT-<first 8 of the appointment id>; capture time is captured_at', () => {
  const p = toDbPayment(dbRow);
  assert.equal(p.orderNumber, 'CONSULT-1234abcd');
  assert.equal(p.orderId, dbRow.appointmentId);
  assert.deepEqual(p.capturedAt, dbRow.capturedAt);
  assert.equal(toDbPayment({ ...dbRow, status: 'created', providerPaymentId: null, capturedAt: null }).capturedAt, null);
  // a refunded row keeps its original capture time
  assert.deepEqual(toDbPayment({ ...dbRow, status: 'refunded' }).capturedAt, dbRow.capturedAt);
});
test('a captured gateway payment matches its consultation row: no difference', () => {
  const at = Math.floor(dbRow.capturedAt!.getTime() / 1000);
  const result = reconcile({
    window: { from: Math.floor(DAY_START.getTime() / 1000), to: Math.floor(DAY_END.getTime() / 1000) },
    gatewayPayments: [{ id: 'pay_X', orderId: 'order_X', amount: FEE, currency: 'INR', status: 'captured', createdAt: at }],
    gatewayRefunds: [],
    dbPayments: [toDbPayment(dbRow)],
    dbRefunds: [],
  });
  assert.equal(result.differences.length, 0);
});

// ---- Razorpay order payments (no network: injected fetch) ----

test('fetchOrderPayments: reads the order payments with Basic auth and keeps only id, status, amount, currency', async () => {
  let seen: { url: string; auth: string | undefined; signal: unknown } | null = null;
  const fake = (async (url: string, init: RequestInit) => {
    seen = { url, auth: (init.headers as Record<string, string>).authorization, signal: init.signal };
    return new Response(
      JSON.stringify({ items: [{ id: 'pay_1', status: 'captured', amount: FEE, currency: 'INR', email: 'x@y.z' }] }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  const items = await fetchOrderPayments('order_1', { fetch: fake, keyId: 'k', keySecret: 's' });
  assert.deepEqual(items, [{ id: 'pay_1', status: 'captured', amount: FEE, currency: 'INR' }]);
  assert.equal(seen!.url, 'https://api.razorpay.com/v1/orders/order_1/payments');
  assert.equal(seen!.auth, 'Basic ' + Buffer.from('k:s').toString('base64'));
  assert.ok(seen!.signal, 'has a timeout signal');
});
test('fetchOrderPayments: throws on a non-2xx answer and without keys', async () => {
  const fake = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(fetchOrderPayments('order_1', { fetch: fake, keyId: 'k', keySecret: 's' }), /500/);
  await assert.rejects(fetchOrderPayments('order_1', { fetch: fake, keyId: '', keySecret: '' }), /not_configured/);
});
