/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderSteps, statusLabel } from './status';

const base = {
  status: 'open',
  paymentMethod: 'prepaid' as const,
  paymentStatus: 'paid',
  fulfillmentStatus: 'unfulfilled',
  deliveryStatus: 'not_shipped',
  placedAt: '2026-12-13T10:48:00Z',
  createdAt: '2026-12-13T10:47:00Z',
  prescriptionId: null as string | null,
  fulfillments: [] as { carrier: string | null; shippedAt: string | null; deliveredAt: string | null }[],
};

test('a paid order is confirmed and being packed', () => {
  const steps = orderSteps(base);
  assert.deepEqual(
    steps.map((s) => [s.title, s.state]),
    [
      ['Order confirmed', 'done'],
      ['Packed at Keva pharmacy', 'current'],
      ['Shipped', 'todo'],
      ['Delivered', 'todo'],
    ],
  );
});

test('an Rx order adds a pharmacist review step', () => {
  const steps = orderSteps({ ...base, prescriptionId: 'rx1' });
  assert.equal(steps[1]!.title, 'Pharmacist review');
  assert.equal(steps[1]!.state, 'current');
});

test('a shipped order names the carrier', () => {
  const steps = orderSteps({
    ...base,
    fulfillmentStatus: 'fulfilled',
    deliveryStatus: 'in_transit',
    fulfillments: [{ carrier: 'Shiprocket', shippedAt: '2026-12-14T05:00:00Z', deliveredAt: null }],
  });
  assert.deepEqual(steps.map((s) => s.state), ['done', 'done', 'current', 'todo']);
  assert.equal(steps[2]!.title, 'Shipped · Shiprocket');
});

test('an unpaid prepaid order waits for payment', () => {
  const steps = orderSteps({ ...base, paymentStatus: 'pending' });
  assert.equal(steps[0]!.title, 'Waiting for payment');
  assert.equal(steps[0]!.state, 'current');
});

test('labels read as a person would say them', () => {
  assert.equal(statusLabel({ ...base, deliveryStatus: 'delivered' }), 'Delivered');
  assert.equal(statusLabel({ ...base, status: 'cancelled' }), 'Cancelled');
  assert.equal(statusLabel({ ...base, paymentMethod: 'cod', paymentStatus: 'cod_pending' }), 'Confirmed · Cash on delivery');
  assert.equal(statusLabel({ ...base, paymentStatus: 'pending' }), 'Payment pending');
  assert.equal(statusLabel(base), 'Confirmed');
});
