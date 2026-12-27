import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';
import { decideConfirmation, decidePriorOrder, isMissingTable, needsGatewayCheck, reconcileScope, reusableOrder, toDbPayment } from './lib/yoga-payments';
import { deliverYogaReceipt, renderYogaEnrolment } from './lib/emails/yoga-enrolment';
import type { Logger, SendEmailInput, SendEmailResult } from './lib/email';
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

test('receipt email: names Aureva Yoga, shows the amount and the month paid; no end date when none is known', () => {
  const m = renderYogaEnrolment({ courseTitle: 'Meru Dhanda', amount: 199900 });
  assert.match(m.text, /Aureva Yoga/);
  assert.match(m.text, /1,999/);
  assert.match(m.text, /covers 1 month\./);
  assert.match(m.text, /set your password/);
  assert.match(m.html, /Aureva Yoga/);
  assert.doesNotMatch(m.text + m.html, /until|\b20\d\d\b|\/day/);
  assert.ok(!m.subject.includes('Meru Dhanda'), 'subject must not carry the course title');
  assert.match(m.subject, /yoga course is ready/);
});

test('receipt email: months and the access end date are shown; a renewal does not promise a new login email', () => {
  const m = renderYogaEnrolment({ courseTitle: 'Meru Dhanda', amount: 599700, months: 3, endsAt: new Date('2027-03-31T06:00:00Z'), renewal: true });
  assert.match(m.text, /covers 3 months\./);
  assert.match(m.text, /until 31 March 2027/);
  assert.match(m.text, /same email as before/);
  assert.doesNotMatch(m.text, /set your password/);
});

const reuseNow = new Date('2026-12-09T06:00:00Z');
const reuseRow = (over: Partial<Parameters<typeof reusableOrder>[0]> = {}) => ({
  status: 'created',
  amount: 249900,
  createdAt: new Date(reuseNow.getTime() - 5 * 60_000),
  ...over,
});

test('reusableOrder: reused when created, same amount, under 15 minutes; not otherwise', () => {
  assert.equal(reusableOrder(reuseRow(), 249900, reuseNow), true);
  assert.equal(reusableOrder(reuseRow({ createdAt: new Date(reuseNow.getTime() - 14 * 60_000) }), 249900, reuseNow), true);
  assert.equal(reusableOrder(reuseRow({ createdAt: new Date(reuseNow.getTime() - 15 * 60_000) }), 249900, reuseNow), false);
  for (const status of ['captured', 'failed']) assert.equal(reusableOrder(reuseRow({ status }), 249900, reuseNow), false);
  assert.equal(reusableOrder(reuseRow(), 199900, reuseNow), false);
  assert.equal(reusableOrder(reuseRow({ createdAt: new Date(reuseNow.getTime() + 60_000) }), 249900, reuseNow), false);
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

test('decidePriorOrder', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  const created = (min: number, amount = 199900) => ({ status: 'created', amount, createdAt: ago(min) });
  assert.equal(decidePriorOrder(null, 199900, now, null), 'new_order');
  assert.equal(decidePriorOrder(created(5), 199900, now, []), 'reuse');
  assert.equal(decidePriorOrder(created(5), 199900, now, [{ status: 'failed' }]), 'reuse');
  assert.equal(decidePriorOrder(created(5), 199900, now, [{ status: 'captured' }]), 'confirm_prior');
  assert.equal(decidePriorOrder(created(5), 199900, now, [{ status: 'authorized' }]), 'payment_pending');
  assert.equal(decidePriorOrder(created(20), 199900, now, [{ status: 'captured' }]), 'confirm_prior');
  assert.equal(decidePriorOrder(created(20), 199900, now, [{ status: 'authorized' }]), 'payment_pending');
  assert.equal(decidePriorOrder(created(20), 199900, now, [{ status: 'failed' }]), 'new_order');
  assert.equal(decidePriorOrder(created(5, 149900), 199900, now, []), 'new_order'); // price changed: not reused
  assert.equal(decidePriorOrder(created(5, 149900), 199900, now, [{ status: 'captured' }]), 'confirm_prior');
  assert.equal(decidePriorOrder({ ...created(5), status: 'captured' }, 199900, now, null), 'new_order');
  assert.equal(decidePriorOrder({ ...created(20), status: 'failed' }, 199900, now, [{ status: 'captured' }]), 'confirm_prior');
});

test('needsGatewayCheck: only a created or failed prior row', () => {
  assert.equal(needsGatewayCheck(null), false);
  assert.equal(needsGatewayCheck({ status: 'created' }), true);
  assert.equal(needsGatewayCheck({ status: 'failed' }), true);
  assert.equal(needsGatewayCheck({ status: 'captured' }), false);
});

test('receipt email: logs the enrolment id and the outcome, never the recipient address', async () => {
  const to = 'asha.rao@example.com';
  const mail = { to, subject: 's', html: '<p>h</p>', text: 't' };
  // Mimics lib/email.ts: given a logger, it prints the address on success and the provider message on failure.
  const fakeSend = (result: SendEmailResult) => async (input: SendEmailInput, log?: Logger) => {
    if (result.sent) log?.info?.(`email sent: "${input.subject}" → ${input.to} (${result.id})`);
    else log?.error(new Error(`resend_send_failed: 422 ${result.reason}`));
    return result;
  };
  for (const result of [
    { sent: true, id: 'em_1' },
    { sent: false, reason: `Invalid \`to\` field: ${to}` },
    { sent: false, reason: 'not_configured' },
  ] as SendEmailResult[]) {
    const lines: string[] = [];
    const log = { info: (m: string) => void lines.push(m), error: (e: unknown) => void lines.push(String(e)) };
    const out = await deliverYogaReceipt('e1', mail, log, fakeSend(result));
    const logged = lines.join('\n');
    assert.match(logged, /e1/);
    assert.ok(!logged.includes(to), `address logged: ${logged}`);
    assert.ok(!(out.reason ?? '').includes(to), 'address returned in the reason');
    assert.equal(out.sent, result.sent);
  }
});

test('decidePriorOrder: a captured prior payment answers already_enrolled while the enrolment is active', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const captured = { status: 'captured', amount: 199900, createdAt: new Date(now.getTime() - 60_000) };
  // Confirmed (webhook or another tab) between the upsert and the read of the payment row.
  assert.equal(decidePriorOrder(captured, 199900, now, null, 'active'), 'already_enrolled');
  // Cancelled and bought again: the enrolment is pending again, so a new order is made.
  assert.equal(decidePriorOrder(captured, 199900, now, null, 'pending'), 'new_order');
  assert.equal(decidePriorOrder(captured, 199900, now, null), 'new_order');
  // The enrolment status only matters for a captured prior row.
  assert.equal(decidePriorOrder({ ...captured, status: 'created' }, 199900, now, [], 'active'), 'reuse');
  assert.equal(decidePriorOrder(null, 199900, now, null, 'active'), 'new_order');
  // A renewal: access has ended or ends soon, so a captured earlier payment no longer blocks a new order.
  assert.equal(decidePriorOrder(captured, 199900, now, null, 'active', true), 'new_order');
  assert.equal(decidePriorOrder(captured, 199900, now, null, 'active', false), 'already_enrolled');
});
