import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, type CartLineInput } from '@store/core';
import { returnLineRefund } from './lib/returns';

/**
 * Return refunds (docs/store-operations.md §6): priced from the order line's own snapshots, per
 * unit in whole paise, with the line's last unit taking the remainder. No database needed.
 */

const line = (over: Partial<Parameters<typeof returnLineRefund>[0]> = {}) => ({
  quantity: 3,
  totalAmount: 30000, // ₹100 × 3, before discount
  discountAmount: 1000,
  taxAmount: 0,
  taxRateBps: 500 as number | null,
  ...over,
});

test('an inclusive order refunds the price after discount: GST is already inside it', () => {
  const l = line({ taxAmount: 1381 });
  // 29000 over 3 units: 9666 each, the last one 9668.
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 0, quantity: 1 }), 9666);
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 0, quantity: 2 }), 19332);
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 2, quantity: 1 }), 9668);
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 0, quantity: 3 }), 29000);
});

test('an exclusive order also refunds the GST that was added to the line', () => {
  const l = line({ taxAmount: 1450 }); // 5% of 29000
  assert.equal(returnLineRefund(l, { taxAdded: true, alreadyReturned: 0, quantity: 3 }), 30450);
  // 30450 / 3 = 10150 exactly: no remainder.
  assert.equal(returnLineRefund(l, { taxAdded: true, alreadyReturned: 1, quantity: 1 }), 10150);
});

test('the GST on a line’s shipping share is not refunded, like the shipping itself', () => {
  // Line tax 1500 covers 29000 of goods and 1000 of shipping at 5%: only 1450 is for the goods.
  const l = line({ taxAmount: 1500 });
  assert.equal(returnLineRefund(l, { taxAdded: true, alreadyReturned: 0, quantity: 3 }), 30450);
  // A legacy line with no rate snapshot refunds its tax as recorded.
  assert.equal(returnLineRefund(line({ taxAmount: 1500, taxRateBps: null }), { taxAdded: true, alreadyReturned: 0, quantity: 3 }), 30500);
});

test('never more units than the line has left, and nothing for none', () => {
  const l = line();
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 3, quantity: 1 }), 0);
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 2, quantity: 5 }), 9668);
  assert.equal(returnLineRefund(l, { taxAdded: false, alreadyReturned: 0, quantity: 0 }), 0);
  assert.equal(returnLineRefund(line({ quantity: 0 }), { taxAdded: false, alreadyReturned: 0, quantity: 1 }), 0);
});

/** Deterministic PRNG (mulberry32), so a failure reproduces. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('random orders: returning every unit, in any split, refunds exactly what the goods were charged', () => {
  const rand = rng(20261206);
  const RATES = [null, 0, 300, 500, 1200, 1800, 2800, 4000];
  for (let run = 0; run < 1000; run++) {
    const n = 1 + Math.floor(rand() * 4);
    const lines: CartLineInput[] = Array.from({ length: n }, () => ({
      unitPriceAmount: 1 + Math.floor(rand() * 300000),
      quantity: 1 + Math.floor(rand() * 7),
      taxRateBps: RATES[Math.floor(rand() * RATES.length)],
    }));
    const inclusive = rand() < 0.5;
    const t = computeTotals({
      lines,
      paymentMethod: 'prepaid',
      discounts: rand() < 0.6 ? [{ id: 'd', title: 'd', code: null, kind: 'percentage', value: Math.floor(rand() * 3000) }] : [],
      shippingBaseAmount: 0,
      freeShippingOnPrepaid: true,
      gstRateBps: 500,
      taxInclusive: inclusive,
    });
    let refunded = 0;
    lines.forEach((l, i) => {
      const lt = t.lineTaxes[i]!;
      const item = {
        quantity: l.quantity,
        totalAmount: l.unitPriceAmount * l.quantity,
        discountAmount: lt.discountAmount,
        taxAmount: lt.taxAmount,
        taxRateBps: lt.taxRateBps,
      };
      // Return the line in random chunks.
      let done = 0;
      while (done < l.quantity) {
        const q = 1 + Math.floor(rand() * (l.quantity - done));
        const r = returnLineRefund(item, { taxAdded: !inclusive, alreadyReturned: done, quantity: q });
        assert.ok(Number.isInteger(r) && r >= 0);
        refunded += r;
        done += q;
      }
    });
    // With no shipping, the goods are the whole order: a full return refunds the order total.
    assert.equal(refunded, t.totalAmount, JSON.stringify({ run, lines, inclusive }));
  }
});
