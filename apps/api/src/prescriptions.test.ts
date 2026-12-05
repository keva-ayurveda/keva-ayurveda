import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRESCRIPTION_SETTINGS,
  addDays,
  istToday,
  mimeTypeForOwnPath,
  newPrescriptionPath,
  orderHoldsPrescription,
  parsePrescriptionSettings,
  prescriptionHoldOf,
  prescriptionUsable,
} from './lib/prescriptions';
import { fulfilmentHoldOf } from './lib/orders';

/** The prescription gate's pure rules (docs/store-operations.md §4). No database needed. */

const USER = '0b5c2c4e-6a57-4c55-9a0e-2d1f3b4a5c6d';
const OTHER = '9f8e7d6c-5b4a-4321-8fed-cba987654321';
const TODAY = '2026-12-05';

const pending = { userId: USER, status: 'pending' as const, validUntil: null };
const approved = (validUntil: string | null) => ({ userId: USER, status: 'approved' as const, validUntil });
const ctx = (over: Partial<Parameters<typeof prescriptionUsable>[1]> = {}) => ({
  userId: USER,
  mode: 'upload' as const,
  today: TODAY,
  heldByLiveOrder: false,
  ...over,
});

test('settings default to off and fall back to off when malformed', () => {
  assert.deepEqual(parsePrescriptionSettings(undefined), { mode: 'off', validityDays: 180 });
  assert.deepEqual(parsePrescriptionSettings({ mode: 'approved' }), { mode: 'approved', validityDays: 180 });
  assert.deepEqual(parsePrescriptionSettings({ mode: 'sometimes' }), DEFAULT_PRESCRIPTION_SETTINGS);
  assert.deepEqual(parsePrescriptionSettings({ mode: 'upload', validityDays: 0 }), DEFAULT_PRESCRIPTION_SETTINGS);
  assert.deepEqual(parsePrescriptionSettings('upload'), DEFAULT_PRESCRIPTION_SETTINGS);
});

test("someone else's prescription reads as not found", () => {
  assert.deepEqual(prescriptionUsable({ ...pending, userId: OTHER }, ctx()), { ok: false, reason: 'not_found' });
  assert.deepEqual(prescriptionUsable(undefined, ctx()), { ok: false, reason: 'not_found' });
});

test("'upload' mode accepts pending and approved, never rejected", () => {
  assert.deepEqual(prescriptionUsable(pending, ctx()), { ok: true });
  assert.deepEqual(prescriptionUsable(approved('2027-06-01'), ctx()), { ok: true });
  assert.deepEqual(prescriptionUsable({ ...pending, status: 'rejected' }, ctx()), { ok: false, reason: 'rejected' });
});

test("'approved' mode needs an approved prescription", () => {
  assert.deepEqual(prescriptionUsable(pending, ctx({ mode: 'approved' })), { ok: false, reason: 'not_approved' });
  assert.deepEqual(prescriptionUsable(approved('2027-06-01'), ctx({ mode: 'approved' })), { ok: true });
});

test('an approval is usable through its valid-until date, not after', () => {
  assert.deepEqual(prescriptionUsable(approved(TODAY), ctx({ mode: 'approved' })), { ok: true });
  assert.deepEqual(prescriptionUsable(approved('2026-12-04'), ctx({ mode: 'approved' })), {
    ok: false,
    reason: 'expired',
  });
  assert.deepEqual(prescriptionUsable(approved('2026-12-04'), ctx()), { ok: false, reason: 'expired' });
});

test('a pending prescription held by a live order cannot move to another; an approved one can', () => {
  assert.deepEqual(prescriptionUsable(pending, ctx({ heldByLiveOrder: true })), { ok: false, reason: 'in_use' });
  assert.deepEqual(prescriptionUsable(approved('2027-01-01'), ctx({ heldByLiveOrder: true })), { ok: true });
});

test('which orders still hold their prescription', () => {
  const CART = 'cart-1';
  assert.equal(orderHoldsPrescription(null), false);
  assert.equal(orderHoldsPrescription({ status: 'open', paymentStatus: 'paid', cartId: 'x' }, CART), true);
  assert.equal(orderHoldsPrescription({ status: 'open', paymentStatus: 'cod_pending', cartId: CART }, CART), true);
  assert.equal(orderHoldsPrescription({ status: 'cancelled', paymentStatus: 'refunded', cartId: 'x' }, CART), false);
  assert.equal(orderHoldsPrescription({ status: 'open', paymentStatus: 'voided', cartId: 'x' }, CART), false);
  // An unpaid attempt on another cart still holds it; the retry on the same cart does not.
  assert.equal(orderHoldsPrescription({ status: 'open', paymentStatus: 'pending', cartId: 'x' }, CART), true);
  assert.equal(orderHoldsPrescription({ status: 'open', paymentStatus: 'pending', cartId: CART }, CART), false);
});

test('upload paths are server-chosen and registrable only by their owner', () => {
  const path = newPrescriptionPath(USER, 'application/pdf');
  assert.match(path, new RegExp(`^${USER}/[0-9a-f-]{36}\\.pdf$`));
  assert.equal(mimeTypeForOwnPath(USER, path), 'application/pdf');
  assert.equal(mimeTypeForOwnPath(USER, newPrescriptionPath(USER, 'image/jpeg')), 'image/jpeg');
  assert.equal(mimeTypeForOwnPath(OTHER, path), null);
  assert.equal(mimeTypeForOwnPath(USER, `${USER}/../${OTHER}/x.pdf`), null);
  assert.equal(mimeTypeForOwnPath(USER, `${USER}/${OTHER}.html`), null);
  assert.equal(mimeTypeForOwnPath(USER, `${USER}/${OTHER}.pdf/extra`), null);
  assert.equal(mimeTypeForOwnPath(USER, `${USER}/${OTHER}.svg`), null);
});

test('dates are IST calendar days', () => {
  assert.equal(istToday(new Date('2026-12-04T18:29:59Z')), '2026-12-04');
  assert.equal(istToday(new Date('2026-12-04T18:30:00Z')), '2026-12-05');
  assert.equal(addDays('2026-12-05', 180), '2027-06-03');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test("an order is held on its own prescription's status", () => {
  assert.equal(prescriptionHoldOf('pending'), 'prescription_pending');
  assert.equal(prescriptionHoldOf('rejected'), 'prescription_rejected');
  assert.equal(prescriptionHoldOf('approved'), null);
  // No prescription on the order (none needed when it was placed): not held for one.
  assert.equal(prescriptionHoldOf(null), null);
  assert.equal(prescriptionHoldOf(undefined), null);
});

test('fulfilment is held for a rejected prescription first, then a stock shortfall, then a pending review', () => {
  assert.equal(fulfilmentHoldOf(null, 0), null);
  assert.equal(fulfilmentHoldOf(null, 2), 'stock_shortfall');
  assert.equal(fulfilmentHoldOf('prescription_pending', 0), 'prescription_pending');
  assert.equal(fulfilmentHoldOf('prescription_pending', 1), 'stock_shortfall');
  assert.equal(fulfilmentHoldOf('prescription_rejected', 0), 'prescription_rejected');
  assert.equal(fulfilmentHoldOf('prescription_rejected', 3), 'prescription_rejected');
});
