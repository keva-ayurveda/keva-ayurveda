import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateProportionally,
  computeLineTaxes,
  computeTotals,
  exclusiveTax,
  formatINR,
  inclusiveTax,
  taxAddedToTotal,
  type CartLineInput,
  type ResolvedDiscount,
} from '@store/core';
import { renderOrderConfirmation, type OrderConfirmationData } from './lib/emails/order-confirmation';

/**
 * Per-line GST (docs/store-operations.md §3): discount and shipping shares, rounding, and that the
 * lines always add up to the order. Pure functions from @store/core, so no database is needed.
 */

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test('allocateProportionally splits in proportion and sums exactly', () => {
  assert.deepEqual(allocateProportionally(100, [1, 1, 1, 1]), [25, 25, 25, 25]);
  assert.deepEqual(allocateProportionally(300, [100, 200]), [100, 200]);
  // 100 over thirds: floors 33/33/33, the spare paisa to the first of the equal remainders.
  assert.deepEqual(allocateProportionally(100, [1, 1, 1]), [34, 33, 33]);
  // Largest remainder wins the spare paise, not position: 10 × (1/6, 2/6, 3/6) = 1.67, 3.33, 5.
  assert.deepEqual(allocateProportionally(10, [1, 2, 3]), [2, 3, 5]);
  assert.deepEqual(allocateProportionally(0, [5, 7]), [0, 0]);
  assert.deepEqual(allocateProportionally(7, []), []);
});

test('allocateProportionally splits evenly when every weight is zero', () => {
  assert.deepEqual(allocateProportionally(5, [0, 0]), [3, 2]);
  assert.deepEqual(allocateProportionally(5, [0, 4]), [0, 5]);
});

test('allocateProportionally stays exact beyond 2^53 intermediate products', () => {
  // ₹1 crore over lines worth ₹99,99,999 and ₹1: total × weight passes 2^53 in floating point.
  const total = 1_000_000_000;
  const weights = [999_999_900, 100, 7];
  const shares = allocateProportionally(total, weights);
  assert.equal(sum(shares), total);
  assert.deepEqual(shares, [999_999_893, 100, 7]);
});

test('allocateProportionally refuses fractional or negative paise', () => {
  assert.throws(() => allocateProportionally(10.5, [1]), RangeError);
  assert.throws(() => allocateProportionally(-1, [1]), RangeError);
  assert.throws(() => allocateProportionally(10, [1, -1]), RangeError);
});

test('inclusive tax is broken out of the price, rounded half up', () => {
  assert.equal(inclusiveTax(10500, 500), 500); // ₹105 incl. 5% → ₹5
  assert.equal(inclusiveTax(11800, 1800), 1800); // ₹118 incl. 18% → ₹18
  assert.equal(inclusiveTax(1000, 1800), 153); // 152.54 → 153
  assert.equal(inclusiveTax(14, 1200), 2); // exactly 1.5 → 2
  assert.equal(inclusiveTax(13, 1200), 1); // 1.39 → 1
  assert.equal(inclusiveTax(99999, 0), 0);
  assert.equal(inclusiveTax(0, 2800), 0);
});

test('exclusive tax is added on top, rounded half up', () => {
  assert.equal(exclusiveTax(10000, 500), 500);
  assert.equal(exclusiveTax(10, 500), 1); // exactly 0.5 → 1
  assert.equal(exclusiveTax(9, 500), 0); // 0.45 → 0
  assert.equal(exclusiveTax(30, 500), 2); // exactly 1.5 → 2
  assert.equal(exclusiveTax(99999, 2800), 28000); // 27999.72 → 28000
});

test('each line uses its own rate, else the store rate', () => {
  const r = computeLineTaxes({
    lines: [
      { amount: 11800, taxRateBps: 1800 },
      { amount: 10500, taxRateBps: null },
      { amount: 5000, taxRateBps: 0 },
    ],
    discountAmount: 0,
    shippingAmount: 0,
    defaultRateBps: 500,
    inclusive: true,
  });
  assert.deepEqual(
    r.lines.map((l) => [l.taxRateBps, l.taxAmount, l.taxableAmount]),
    [
      [1800, 1800, 10000],
      [500, 500, 10000],
      [0, 0, 5000],
    ],
  );
  assert.equal(r.taxAmount, 2300);
});

test('the order discount is shared by line value and taxed after the discount', () => {
  // ₹1,000 at 18% and ₹500 at 5%, ₹150 off: shares 100 and 50.
  const r = computeLineTaxes({
    lines: [
      { amount: 100000, taxRateBps: 1800 },
      { amount: 50000, taxRateBps: 500 },
    ],
    discountAmount: 15000,
    shippingAmount: 0,
    defaultRateBps: 500,
    inclusive: true,
  });
  assert.deepEqual(r.lines.map((l) => l.discountAmount), [10000, 5000]);
  // 90000 × 18/118 = 13728.81 → 13729; 45000 × 5/105 = 2142.86 → 2143.
  assert.deepEqual(r.lines.map((l) => l.taxAmount), [13729, 2143]);
  assert.equal(r.taxAmount, 13729 + 2143);
  assert.deepEqual(r.lines.map((l) => l.taxableAmount), [90000 - 13729, 45000 - 2143]);
});

test('shipping is shared by discounted line value and taxed at each line rate', () => {
  const r = computeLineTaxes({
    lines: [
      { amount: 30000, taxRateBps: 1200 },
      { amount: 10000, taxRateBps: 500 },
    ],
    discountAmount: 0,
    shippingAmount: 19900,
    defaultRateBps: 500,
    inclusive: true,
  });
  assert.deepEqual(r.lines.map((l) => l.shippingAmount), [14925, 4975]);
  assert.equal(sum(r.lines.map((l) => l.shippingAmount)), 19900);
  // (30000 + 14925) × 12/112 = 4813.39 → 4813; (10000 + 4975) × 5/105 = 713.10 → 713.
  assert.deepEqual(r.lines.map((l) => l.taxAmount), [4813, 713]);
});

test('a discount larger than the lines is refused', () => {
  assert.throws(
    () =>
      computeLineTaxes({
        lines: [{ amount: 100 }],
        discountAmount: 101,
        shippingAmount: 0,
        defaultRateBps: 500,
        inclusive: true,
      }),
    RangeError,
  );
});

const tenPercent: ResolvedDiscount = { id: 'd1', title: '10% off', code: 'TEN', kind: 'percentage', value: 1000 };

test('computeTotals, inclusive: the total is unchanged and contains the line taxes', () => {
  const lines: CartLineInput[] = [
    { unitPriceAmount: 59900, quantity: 2, taxRateBps: 1800 },
    { unitPriceAmount: 24900, quantity: 1 },
  ];
  const t = computeTotals({
    lines,
    paymentMethod: 'cod',
    discounts: [tenPercent],
    shippingBaseAmount: 19900,
    freeShippingOnPrepaid: true,
    gstRateBps: 500,
  });
  assert.equal(t.subtotalAmount, 144700);
  assert.equal(t.discountAmount, 14470);
  assert.equal(t.totalAmount, 144700 - 14470 + 19900);
  assert.equal(t.codAmount, t.totalAmount);
  assert.equal(t.lineTaxes.length, 2);
  assert.equal(sum(t.lineTaxes.map((l) => l.discountAmount)), t.discountAmount);
  assert.equal(sum(t.lineTaxes.map((l) => l.shippingAmount)), t.shippingAmount);
  assert.equal(sum(t.lineTaxes.map((l) => l.taxAmount)), t.taxAmount);
  assert.deepEqual(t.lineTaxes.map((l) => l.taxRateBps), [1800, 500]);
});

test('computeTotals, exclusive: line taxes are added to the total', () => {
  const t = computeTotals({
    lines: [
      { unitPriceAmount: 10000, quantity: 1, taxRateBps: 1800 },
      { unitPriceAmount: 10000, quantity: 1 },
    ],
    paymentMethod: 'prepaid',
    discounts: [],
    shippingBaseAmount: 19900,
    freeShippingOnPrepaid: true,
    gstRateBps: 500,
    taxInclusive: false,
  });
  assert.equal(t.shippingAmount, 0);
  assert.equal(t.taxAmount, 1800 + 500);
  assert.equal(t.totalAmount, 20000 + 2300);
  assert.deepEqual(t.lineTaxes.map((l) => l.taxableAmount), [10000, 10000]);
});

test('computeTotals with no tax anywhere charges none', () => {
  const t = computeTotals({
    lines: [{ unitPriceAmount: 12345, quantity: 3 }],
    paymentMethod: 'prepaid',
    discounts: [],
    shippingBaseAmount: 0,
    freeShippingOnPrepaid: false,
    gstRateBps: 0,
    taxInclusive: false,
  });
  assert.equal(t.taxAmount, 0);
  assert.equal(t.totalAmount, 37035);
});

test('computeTotals on an empty cart', () => {
  const t = computeTotals({
    lines: [],
    paymentMethod: 'prepaid',
    discounts: [],
    shippingBaseAmount: 19900,
    freeShippingOnPrepaid: true,
    gstRateBps: 500,
  });
  assert.deepEqual(t.lineTaxes, []);
  assert.equal(t.taxAmount, 0);
  assert.equal(t.totalAmount, 0);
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

test('random carts: shares and taxes always add up to the order', () => {
  const rand = rng(20261205);
  const RATES = [null, 0, 300, 500, 1200, 1800, 2800, 4000];
  for (let run = 0; run < 2000; run++) {
    const n = 1 + Math.floor(rand() * 6);
    const lines: CartLineInput[] = Array.from({ length: n }, () => ({
      unitPriceAmount: Math.floor(rand() * 500000),
      quantity: 1 + Math.floor(rand() * 5),
      taxRateBps: RATES[Math.floor(rand() * RATES.length)],
    }));
    const inclusive = rand() < 0.5;
    const discounts: ResolvedDiscount[] =
      rand() < 0.6
        ? [{ id: 'd', title: 'd', code: null, kind: rand() < 0.5 ? 'percentage' : 'fixed_amount', value: Math.floor(rand() * 5000) }]
        : [];
    const t = computeTotals({
      lines,
      paymentMethod: rand() < 0.5 ? 'cod' : 'prepaid',
      discounts,
      shippingBaseAmount: Math.floor(rand() * 30000),
      freeShippingOnPrepaid: rand() < 0.5,
      gstRateBps: 500,
      taxInclusive: inclusive,
    });
    const ctx = JSON.stringify({ run, lines, discounts, inclusive });
    assert.equal(sum(t.lineTaxes.map((l) => l.discountAmount)), t.discountAmount, ctx);
    assert.equal(sum(t.lineTaxes.map((l) => l.shippingAmount)), t.shippingAmount, ctx);
    assert.equal(sum(t.lineTaxes.map((l) => l.taxAmount)), t.taxAmount, ctx);
    const goods = t.subtotalAmount - t.discountAmount + t.shippingAmount;
    assert.equal(t.totalAmount, goods + (inclusive ? 0 : t.taxAmount), ctx);
    // The order's own totals say whether GST was added on top: no setting snapshot needed.
    assert.equal(taxAddedToTotal(t), !inclusive && t.taxAmount > 0, ctx);
    t.lineTaxes.forEach((l, i) => {
      const gross = lines[i]!.unitPriceAmount * lines[i]!.quantity;
      assert.ok(l.discountAmount >= 0 && l.discountAmount <= gross, ctx);
      assert.ok(Number.isInteger(l.taxAmount) && l.taxAmount >= 0, ctx);
      // Taxable value plus tax is the line's share of what the customer pays.
      const share = gross - l.discountAmount + l.shippingAmount;
      assert.equal(l.taxableAmount + (inclusive ? l.taxAmount : 0), share, ctx);
    });
  }
});

test('the 3% and 40% GST rates', () => {
  assert.equal(exclusiveTax(10000, 300), 300);
  assert.equal(inclusiveTax(10300, 300), 300);
  assert.equal(exclusiveTax(10000, 4000), 4000);
  assert.equal(inclusiveTax(14000, 4000), 4000);
});

test('an order says whether its GST was added on top of the prices', () => {
  const base = { subtotalAmount: 20000, discountAmount: 1000, shippingAmount: 500 };
  assert.equal(taxAddedToTotal({ ...base, taxAmount: 950, totalAmount: 19500 }), false); // inclusive
  assert.equal(taxAddedToTotal({ ...base, taxAmount: 950, totalAmount: 20450 }), true); // exclusive
  assert.equal(taxAddedToTotal({ ...base, taxAmount: 0, totalAmount: 19500 }), false); // no tax
});

const confirmation = (over: Partial<OrderConfirmationData>): OrderConfirmationData => ({
  orderNumber: 'ORD-1001',
  email: 'buyer@example.com',
  paymentMethod: 'prepaid',
  items: [{ productTitle: 'Item', variantTitle: null, quantity: 1, totalAmount: 100000 }],
  subtotalAmount: 100000,
  discountAmount: 0,
  shippingAmount: 0,
  taxAmount: 4762,
  totalAmount: 100000,
  codAmount: 0,
  shippingAddress: { name: 'Asha Rao', line1: '1 Road', city: 'City', state: 'State', pincode: '560001' },
  trackUrl: 'https://example.com/track',
  ...over,
});

test('the confirmation email says GST is included only when prices include it', () => {
  const incl = renderOrderConfirmation(confirmation({}));
  assert.ok(incl.text.includes(`Total: ${formatINR(100000)} (includes ${formatINR(4762)} GST)`), incl.text);
  assert.ok(incl.html.includes(`Includes ${formatINR(4762)} GST`));
  assert.doesNotMatch(incl.text, /^GST:/m);

  const excl = renderOrderConfirmation(confirmation({ taxAmount: 5000, totalAmount: 105000 }));
  assert.doesNotMatch(excl.text, /includes/i);
  assert.doesNotMatch(excl.html, /Includes/);
  assert.ok(excl.text.includes(`\nGST: ${formatINR(5000)}\nTotal: ${formatINR(105000)}\n`), excl.text);
  assert.match(excl.html, />GST</);
});
