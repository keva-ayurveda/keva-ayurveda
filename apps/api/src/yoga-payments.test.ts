import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';
import { accessWindow, decideConfirmation, isMissingTable, reconcileScope, reusableOrder, toDbPayment } from './lib/yoga-payments';
import { renderYogaEnrolment } from './lib/emails/yoga-enrolment';
import { reconcile } from './lib/reconcile';

const created = { status: 'created', amount: 249900, currency: 'INR' };

test('decideConfirmation: an already captured payment is a no-op', () => {
  assert.equal(decideConfirmation({ ...created, status: 'captured' }, { amount: 249900, currency: 'INR' }), 'noop');
});
test('decideConfirmation: equal amount and currency confirm', () => {
  assert.equal(decideConfirmation(created, { amount: 249900, currency: 'INR' }), 'confirm');
});
test('decideConfirmation: a different amount is a mismatch', () => {
  assert.equal(decideConfirmation({ ...created, amount: 199900 }, { amount: 249900, currency: 'INR' }), 'mismatch');
});
test('decideConfirmation: a different currency is a mismatch', () => {
  assert.equal(decideConfirmation(created, { amount: 249900, currency: 'USD' }), 'mismatch');
});
test('decideConfirmation: no gateway amount confirms', () => {
  assert.equal(decideConfirmation(created, {}), 'confirm');
});
test('decideConfirmation: a failed attempt that is later paid is confirmed', () => {
  assert.equal(decideConfirmation({ ...created, status: 'failed' }, { amount: 249900, currency: 'INR' }), 'confirm');
});

const NOW = new Date('2026-12-09T06:00:00Z');
const DAY = 24 * 60 * 60_000;

test('accessWindow: first purchase starts now', () => {
  const w = accessWindow({ startsAt: null, endsAt: null }, 30, NOW);
  assert.equal(w.startsAt.getTime(), NOW.getTime());
  assert.equal(w.endsAt.getTime(), NOW.getTime() + 30 * DAY);
});
test('accessWindow: extending running access keeps the start and adds to the end', () => {
  const startsAt = new Date(NOW.getTime() - 10 * DAY);
  const endsAt = new Date(NOW.getTime() + 5 * DAY);
  const w = accessWindow({ startsAt, endsAt }, 30, NOW);
  assert.equal(w.startsAt.getTime(), startsAt.getTime());
  assert.equal(w.endsAt.getTime(), endsAt.getTime() + 30 * DAY);
});
test('accessWindow: expired access restarts from now', () => {
  const w = accessWindow({ startsAt: new Date(NOW.getTime() - 60 * DAY), endsAt: new Date(NOW.getTime() - DAY) }, 30, NOW);
  assert.equal(w.startsAt.getTime(), NOW.getTime());
  assert.equal(w.endsAt.getTime(), NOW.getTime() + 30 * DAY);
});

test('a captured gateway payment matches its yoga row: no missing_in_db', () => {
  const row = toDbPayment({
    id: 'p1',
    enrolmentId: 'e1',
    courseSlug: 'calm-mind',
    providerOrderId: 'order_1',
    providerPaymentId: 'pay_1',
    amount: 249900,
    currency: 'INR',
    status: 'captured',
    capturedAt: new Date('2026-12-09T05:00:00Z'),
  });
  assert.equal(row.orderNumber, 'YOGA-calm-mind');
  assert.equal(row.orderId, 'e1');
  const from = Math.floor(Date.parse('2026-12-08T18:30:00Z') / 1000);
  const result = reconcile({
    window: { from, to: from + 86400 },
    gatewayPayments: [
      { id: 'pay_1', orderId: 'order_1', amount: 249900, currency: 'INR', status: 'captured', createdAt: from + 3600 * 10 },
    ],
    gatewayRefunds: [],
    dbPayments: [row],
    dbRefunds: [],
  });
  assert.equal(result.differences.filter((d) => d.kind === 'missing_in_db').length, 0);
});

test('confirmation email: title, India date, course link, no health wording', () => {
  const m = renderYogaEnrolment({ courseTitle: 'Calm Mind', courseSlug: 'calm-mind', endsAt: new Date('2026-12-31T20:00:00Z') });
  assert.match(m.text, /1 Jan 2027/); // 20:00 UTC on 31 Dec is already 1 Jan in India
  assert.match(m.text, /\/yoga\/courses\/calm-mind/);
  assert.ok(!m.subject.includes('Calm Mind'), 'subject must not carry the course title');
  assert.doesNotMatch(m.html.match(/<title>.*?<\/title>/s)?.[0] ?? '', /Calm Mind/);
  assert.doesNotMatch(m.html + m.text + m.subject, /Aureva|health|medical|condition/i);
});

const reuseNow = new Date('2026-12-09T06:00:00Z');
const reuseOpt = { id: 'opt-1', amount: 249900, accessDays: 30 };
const reuseRow = (over: Partial<Parameters<typeof reusableOrder>[0]> = {}) => ({
  status: 'created',
  priceOptionId: 'opt-1',
  amount: 249900,
  accessDays: 30,
  createdAt: new Date(reuseNow.getTime() - 5 * 60_000),
  ...over,
});

test('reusableOrder: a fresh unpaid order for the same option and price is reused', () => {
  assert.equal(reusableOrder(reuseRow(), reuseOpt, reuseNow), true);
});
test('reusableOrder: not reused at 15 minutes or older', () => {
  assert.equal(reusableOrder(reuseRow({ createdAt: new Date(reuseNow.getTime() - 15 * 60_000) }), reuseOpt, reuseNow), false);
  assert.equal(reusableOrder(reuseRow({ createdAt: new Date(reuseNow.getTime() - 14 * 60_000) }), reuseOpt, reuseNow), true);
});
test('reusableOrder: not reused unless status is created', () => {
  for (const status of ['captured', 'failed']) assert.equal(reusableOrder(reuseRow({ status }), reuseOpt, reuseNow), false);
});
test('reusableOrder: not reused when amount, access days or option differ', () => {
  assert.equal(reusableOrder(reuseRow(), { ...reuseOpt, amount: 199900 }, reuseNow), false);
  assert.equal(reusableOrder(reuseRow(), { ...reuseOpt, accessDays: 90 }, reuseNow), false);
  assert.equal(reusableOrder(reuseRow({ priceOptionId: 'opt-2' }), reuseOpt, reuseNow), false);
});

test('isMissingTable: a plain error with code 42P01', () => {
  assert.equal(isMissingTable(Object.assign(new Error('relation "yoga_payments" does not exist'), { code: '42P01' })), true);
});
test('isMissingTable: the code nested in cause (drizzle wraps the driver error)', () => {
  assert.equal(isMissingTable(new Error('Failed query', { cause: { code: '42P01' } })), true);
});
test('isMissingTable: any other code is not missing', () => {
  assert.equal(isMissingTable(Object.assign(new Error('deadlock'), { code: '40P01' })), false);
  assert.equal(isMissingTable(new Error('Failed query', { cause: { code: '57014' } })), false);
  assert.equal(isMissingTable(new Error('connection reset')), false);
});
test('isMissingTable: a non-error value is not missing', () => {
  assert.equal(isMissingTable(undefined), false);
  assert.equal(isMissingTable(null), false);
  assert.equal(isMissingTable('42P01'), false);
  assert.equal(isMissingTable(42), false);
});

const pg = new PgDialect();
const DAY_START = new Date('2026-12-08T18:30:00Z');
const DAY_END = new Date('2026-12-09T18:30:00Z');

test('reconcileScope: no gateway order ids gives the time window only, with no in clause', () => {
  const q = pg.sqlToQuery(reconcileScope(DAY_START, DAY_END, [])!);
  assert.doesNotMatch(q.sql, / in /i);
  assert.match(q.sql, /"captured_at"/);
  assert.match(q.sql, /"created_at"/);
});
test('reconcileScope: gateway order ids add the provider order id match, de-duplicated', () => {
  const q = pg.sqlToQuery(reconcileScope(DAY_START, DAY_END, ['order_A', 'order_B', 'order_A'])!);
  assert.match(q.sql, /"provider_order_id" in \(\$\d+, \$\d+\)/i);
  assert.equal(q.params.filter((p) => p === 'order_A').length, 1);
  assert.ok(q.params.includes('order_B'));
  assert.ok(q.params.includes('razorpay'));
});
