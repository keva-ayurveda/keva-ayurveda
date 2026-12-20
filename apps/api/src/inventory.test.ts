import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { schema } from '@store/db';
import { inventoryAdminRoutes } from './routes/admin-inventory';
import {
  DEFAULT_INVENTORY_SETTINGS,
  InventoryError,
  addDays,
  applyDeltas,
  batchState,
  countDeltas,
  csvCell,
  daysBetween,
  decodeCursor,
  deltaProblem,
  duplicateCountRows,
  effectiveThreshold,
  encodeCursor,
  fefoCapacity,
  heldUnits,
  importRowError,
  inventoryErrorStatus,
  isIsoDate,
  kindDeltas,
  lotDatesMatch,
  lotInputError,
  lotTier,
  movementQuantity,
  orderStockState,
  pageLimit,
  parseInventorySettings,
  planAll,
  planFefo,
  planReturnLots,
  planTakes,
  productFormDelta,
  replayMovements,
  reservableAt,
  shortfallOf,
  splitLevelAcrossLots,
  stockFlags,
  storeDate,
  storeDayStart,
  toCsv,
  variantTitleOf,
  withReceiveLine,
  type MovementKind,
  type StockFigures,
} from './lib/inventory-rules';

const ALL_KINDS = schema.inventoryMovementKind.enumValues as readonly MovementKind[];
const invariant = (l: StockFigures) => l.available === l.onHand - l.committed - l.unavailable;

// ---------- movement deltas (contract §1 kind table) ----------

test('each kind moves exactly the figures the contract table lists', () => {
  const n = 3;
  const expected: Record<Exclude<MovementKind, 'count'>, StockFigures> = {
    receive: { onHand: n, available: n, committed: 0, unavailable: 0 },
    adjust: { onHand: n, available: n, committed: 0, unavailable: 0 },
    reserve: { onHand: 0, available: -n, committed: n, unavailable: 0 },
    release: { onHand: 0, available: n, committed: -n, unavailable: 0 },
    commit: { onHand: -n, available: 0, committed: -n, unavailable: 0 },
    return_restock: { onHand: n, available: n, committed: 0, unavailable: 0 },
    return_damaged: { onHand: n, available: 0, committed: 0, unavailable: n },
    damage: { onHand: 0, available: -n, committed: 0, unavailable: n },
    expire: { onHand: 0, available: -n, committed: 0, unavailable: n },
    write_off: { onHand: -n, available: 0, committed: 0, unavailable: -n },
    transfer_out: { onHand: -n, available: -n, committed: 0, unavailable: 0 },
    transfer_in: { onHand: n, available: n, committed: 0, unavailable: 0 },
  };
  for (const kind of ALL_KINDS) {
    if (kind === 'count') continue;
    assert.deepEqual(kindDeltas(kind, n), expected[kind], kind);
  }
  // Every schema kind is covered (count has its own function).
  assert.deepEqual(new Set([...Object.keys(expected), 'count']), new Set(ALL_KINDS));
});

test('every kind keeps available = on_hand − committed − unavailable', () => {
  const start: StockFigures = { onHand: 20, available: 12, committed: 5, unavailable: 3 };
  assert.ok(invariant(start));
  for (const kind of ALL_KINDS) {
    const d = kind === 'count' ? countDeltas(start.onHand, 7) : kindDeltas(kind, 2);
    assert.ok(invariant(applyDeltas(start, d)), kind);
  }
  assert.ok(invariant(applyDeltas(start, kindDeltas('adjust', -4))));
});

test('adjust is signed; other kinds refuse a negative quantity and non-integers', () => {
  assert.deepEqual(kindDeltas('adjust', -2), { onHand: -2, available: -2, committed: 0, unavailable: 0 });
  assert.throws(() => kindDeltas('receive', -1), RangeError);
  assert.throws(() => kindDeltas('commit', 1.5), RangeError);
});

test('count sets on hand to the counted figure; the difference lands on available', () => {
  assert.deepEqual(countDeltas(10, 7), { onHand: -3, available: -3, committed: 0, unavailable: 0 });
  assert.deepEqual(countDeltas(4, 9), { onHand: 5, available: 5, committed: 0, unavailable: 0 });
  assert.deepEqual(countDeltas(5, 5), { onHand: 0, available: 0, committed: 0, unavailable: 0 });
  assert.throws(() => countDeltas(5, -1), RangeError);
});

test('movement quantity is always positive units moved', () => {
  assert.equal(movementQuantity('reserve', kindDeltas('reserve', 4)), 4);
  assert.equal(movementQuantity('release', kindDeltas('release', 4)), 4);
  assert.equal(movementQuantity('damage', kindDeltas('damage', 2)), 2);
  assert.equal(movementQuantity('expire', kindDeltas('expire', 2)), 2);
  assert.equal(movementQuantity('write_off', kindDeltas('write_off', 2)), 2);
  assert.equal(movementQuantity('adjust', kindDeltas('adjust', -6)), 6);
  assert.equal(movementQuantity('count', countDeltas(10, 4)), 6);
  assert.equal(movementQuantity('transfer_out', kindDeltas('transfer_out', 3)), 3);
});

test('a change that would push a figure below zero names the figure', () => {
  const level: StockFigures = { onHand: 5, available: 2, committed: 3, unavailable: 0 };
  assert.equal(deltaProblem(level, kindDeltas('reserve', 3)), 'insufficient_available');
  assert.equal(deltaProblem(level, kindDeltas('reserve', 2)), null);
  assert.equal(deltaProblem(level, kindDeltas('write_off', 1)), 'insufficient_unavailable');
  assert.equal(deltaProblem(level, kindDeltas('release', 4)), 'insufficient_committed');
  assert.equal(deltaProblem(level, kindDeltas('damage', 3)), 'insufficient_available');
  assert.equal(deltaProblem(level, countDeltas(5, 2)), 'insufficient_available');
  // Only figures the change moves are checked: a legacy row that is already off can be fixed.
  const legacy: StockFigures = { onHand: 1, available: 1, committed: 0, unavailable: -2 };
  assert.equal(deltaProblem(legacy, kindDeltas('receive', 1)), null);
});

test('replaying movements reproduces the level', () => {
  const ledger = [
    kindDeltas('receive', 10),
    kindDeltas('reserve', 3),
    kindDeltas('commit', 2),
    kindDeltas('release', 1),
    kindDeltas('damage', 2),
    kindDeltas('write_off', 1),
    kindDeltas('return_restock', 1),
    kindDeltas('return_damaged', 1),
    countDeltas(9, 6), // on hand was 9 by then; counted 6
  ];
  const level = replayMovements(ledger);
  assert.deepEqual(level, { onHand: 6, available: 4, committed: 0, unavailable: 2 });
  assert.ok(invariant(level));
});

// ---------- dates ----------

test('store dates are Asia/Kolkata calendar days', () => {
  assert.equal(storeDate(new Date('2026-12-04T18:29:59Z')), '2026-12-04');
  assert.equal(storeDate(new Date('2026-12-04T18:30:00Z')), '2026-12-05');
  assert.equal(storeDayStart('2026-12-05').toISOString(), '2026-12-04T18:30:00.000Z');
});

test('date arithmetic and validation', () => {
  assert.equal(daysBetween('2026-12-05', '2026-12-25'), 20);
  assert.equal(daysBetween('2026-12-05', '2026-12-01'), -4);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.ok(isIsoDate('2028-02-29'));
  assert.ok(!isIsoDate('2027-02-29'));
  assert.ok(!isIsoDate('2026-13-01'));
  assert.ok(!isIsoDate('05-12-2026'));
  assert.ok(!isIsoDate(20261205));
});

// ---------- settings and thresholds ----------

test('inventory settings fall back to the contract defaults', () => {
  assert.deepEqual(parseInventorySettings(null), DEFAULT_INVENTORY_SETTINGS);
  assert.deepEqual(DEFAULT_INVENTORY_SETTINGS, {
    lowStockThreshold: 5,
    reservationMinutes: 15,
    expiryWarningDays: 90,
    minShelfLifeDays: 0,
    requireExpiryForBatches: true,
  });
  const s = parseInventorySettings({
    lowStockThreshold: 12,
    reservationMinutes: 2, // below the 5-minute floor
    expiryWarningDays: '30', // wrong type
    minShelfLifeDays: 45,
    requireExpiryForBatches: false,
    junk: true,
  });
  assert.deepEqual(s, {
    lowStockThreshold: 12,
    reservationMinutes: 15,
    expiryWarningDays: 90,
    minShelfLifeDays: 45,
    requireExpiryForBatches: false,
  });
});

test('the variant threshold overrides the store default; low and out per the contract', () => {
  assert.equal(effectiveThreshold(null, 5), 5);
  assert.equal(effectiveThreshold(undefined, 5), 5);
  assert.equal(effectiveThreshold(0, 5), 0);
  assert.equal(effectiveThreshold(8, 5), 8);
  assert.deepEqual(stockFlags(0, 5), { isLow: false, isOut: true });
  assert.deepEqual(stockFlags(-1, 5), { isLow: false, isOut: true });
  assert.deepEqual(stockFlags(1, 5), { isLow: true, isOut: false });
  assert.deepEqual(stockFlags(5, 5), { isLow: true, isOut: false });
  assert.deepEqual(stockFlags(6, 5), { isLow: false, isOut: false });
  assert.deepEqual(stockFlags(3, 0), { isLow: false, isOut: false });
});

// ---------- batches ----------

const TODAY = '2026-12-05';

test('batch state: expired past its date or once the job ran, expiring inside the warning window', () => {
  assert.deepEqual(batchState({ expiryDate: '2026-12-04' }, TODAY, 90), { state: 'expired', daysToExpiry: -1 });
  assert.deepEqual(batchState({ expiryDate: TODAY }, TODAY, 90), { state: 'expiring', daysToExpiry: 0 });
  assert.deepEqual(batchState({ expiryDate: '2027-03-05' }, TODAY, 90), { state: 'expiring', daysToExpiry: 90 });
  assert.deepEqual(batchState({ expiryDate: '2027-03-06' }, TODAY, 90), { state: 'ok', daysToExpiry: 91 });
  assert.deepEqual(batchState({ expiryDate: null }, TODAY, 90), { state: 'ok', daysToExpiry: null });
  assert.equal(batchState({ expiryDate: '2027-06-01', expiredAt: new Date() }, TODAY, 90).state, 'expired');
});

test('lot tier honours the minimum shelf life', () => {
  assert.equal(lotTier({ expiryDate: TODAY }, TODAY, 0), 'sellable');
  assert.equal(lotTier({ expiryDate: '2026-12-04' }, TODAY, 0), 'expired');
  assert.equal(lotTier({ expiryDate: '2026-12-20' }, TODAY, 30), 'short_dated');
  assert.equal(lotTier({ expiryDate: '2027-01-04' }, TODAY, 30), 'sellable');
  assert.equal(lotTier({ expiryDate: null }, TODAY, 30), 'sellable');
  assert.equal(lotTier({ expiryDate: '2030-01-01', expiredAt: '2026-12-01T00:00:00Z' }, TODAY, 0), 'expired');
});

const lots = [
  { id: 'late', expiryDate: '2027-09-01', sellable: 10, receivedAt: '2026-06-01T00:00:00Z' },
  { id: 'none', expiryDate: null, sellable: 10 },
  { id: 'soon', expiryDate: '2027-01-10', sellable: 4, receivedAt: '2026-05-01T00:00:00Z' },
  { id: 'gone', expiryDate: '2026-11-30', sellable: 5 },
  { id: 'short', expiryDate: '2026-12-15', sellable: 3 },
];

test('FEFO takes the earliest unexpired expiry first, null expiry last', () => {
  assert.deepEqual(planFefo(lots, 6, TODAY, 30), {
    takes: [
      { lotId: 'soon', quantity: 4, tier: 'sellable' },
      { lotId: 'late', quantity: 2, tier: 'sellable' },
    ],
    shortfall: 0,
  });
  assert.deepEqual(
    planFefo(lots, 20, TODAY, 30).takes.map((t) => t.lotId),
    ['soon', 'late', 'none'],
  );
});

test('FEFO skips expired and short-dated lots unless falling back', () => {
  const noFallback = planFefo(lots, 30, TODAY, 30);
  assert.equal(noFallback.shortfall, 6);
  assert.ok(!noFallback.takes.some((t) => t.lotId === 'gone' || t.lotId === 'short'));
  const fallback = planFefo(lots, 30, TODAY, 30, { fallback: true });
  assert.deepEqual(
    fallback.takes.map((t) => [t.lotId, t.quantity, t.tier]),
    [
      ['soon', 4, 'sellable'],
      ['late', 10, 'sellable'],
      ['none', 10, 'sellable'],
      ['short', 3, 'short_dated'],
      ['gone', 3, 'expired'],
    ],
  );
  assert.equal(fallback.shortfall, 0);
  // minShelfLifeDays 0: the short lot is sellable and goes first.
  assert.equal(planFefo(lots, 1, TODAY, 0).takes[0]!.lotId, 'short');
});

test('FEFO ties break on the oldest receipt, and empty lots are skipped', () => {
  const tied = [
    { id: 'b', expiryDate: '2027-01-01', sellable: 2, receivedAt: '2026-03-01T00:00:00Z' },
    { id: 'a', expiryDate: '2027-01-01', sellable: 2, receivedAt: '2026-02-01T00:00:00Z' },
    { id: 'z', expiryDate: '2026-12-31', sellable: 0 },
  ];
  assert.deepEqual(
    planFefo(tied, 3, TODAY, 0).takes.map((t) => t.lotId),
    ['a', 'b'],
  );
});

test('a batch-tracked location reserves only what sellable lots can cover', () => {
  assert.equal(fefoCapacity(lots, TODAY, 30), 24);
  assert.equal(reservableAt({ available: 30, committed: 2 }, 24), 22);
  assert.equal(reservableAt({ available: 5, committed: 2 }, 24), 5);
  assert.equal(reservableAt({ available: 5, committed: 30 }, 24), 0);
  assert.equal(reservableAt({ available: 7, committed: 0 }, null), 7);
  assert.equal(reservableAt({ available: -2, committed: 0 }, null), 0);
});

test('planTakes spreads a quantity over places in order', () => {
  const places = [{ capacity: 2 }, { capacity: 0 }, { capacity: 5 }];
  assert.deepEqual(
    planTakes(places, 4).map((t) => t.quantity),
    [2, 2],
  );
  assert.equal(
    planTakes(places, 10).reduce((s, t) => s + t.quantity, 0),
    7,
  );
  assert.deepEqual(planTakes(places, 0), []);
});

test('returns go back into the lots the line was sold from, the rest to the newest lot', () => {
  const allocations = [
    { batchId: 'A', quantity: 2 },
    { batchId: 'B', quantity: 3 },
    { batchId: 'A', quantity: 1 },
    { batchId: null, quantity: 4 },
  ];
  assert.deepEqual(planReturnLots(allocations, 4), {
    takes: [
      { batchId: 'A', quantity: 3 },
      { batchId: 'B', quantity: 1 },
    ],
    remainder: 0,
  });
  assert.deepEqual(planReturnLots(allocations, 8), {
    takes: [
      { batchId: 'A', quantity: 3 },
      { batchId: 'B', quantity: 3 },
    ],
    remainder: 2,
  });
  assert.deepEqual(planReturnLots([], 2), { takes: [], remainder: 2 });
});

test('a level split over its lots adds back up to the level', () => {
  const level: StockFigures = { onHand: 22, available: 13, committed: 5, unavailable: 4 };
  const split = splitLevelAcrossLots(
    level,
    [
      { id: 'soon', quantity: 6, unavailable: 0, expiryDate: '2026-12-25' },
      { id: 'expired', quantity: 4, unavailable: 4, expiryDate: '2026-11-25', expiredAt: '2026-11-26T00:00:00Z' },
      { id: 'fresh', quantity: 12, unavailable: 0, expiryDate: '2028-01-01' },
    ],
    TODAY,
    0,
  );
  const sum = [...split.values()].reduce<StockFigures>((s, l) => applyDeltas(s, l), {
    onHand: 0,
    available: 0,
    committed: 0,
    unavailable: 0,
  });
  assert.deepEqual(sum, level);
  assert.deepEqual(split.get('soon'), { onHand: 6, available: 1, committed: 5, unavailable: 0 });
  assert.deepEqual(split.get('expired'), { onHand: 4, available: 0, committed: 0, unavailable: 4 });
});

// ---------- receiving and import ----------

const settings = { requireExpiryForBatches: true };

test('lot details of a receipt', () => {
  assert.equal(lotInputError({ trackBatches: false }, settings, TODAY), null);
  assert.equal(lotInputError({ trackBatches: true }, settings, TODAY), 'batch_required');
  assert.equal(lotInputError({ trackBatches: true, batchNumber: '  ' }, settings, TODAY), 'batch_required');
  assert.equal(lotInputError({ trackBatches: true, batchNumber: 'L1' }, settings, TODAY), 'expiry_required');
  assert.equal(lotInputError({ trackBatches: true, batchNumber: 'L1' }, { requireExpiryForBatches: false }, TODAY), null);
  assert.equal(lotInputError({ trackBatches: true, batchNumber: 'L1', expiryDate: '2026-12-04' }, settings, TODAY), 'batch_expired');
  assert.equal(lotInputError({ trackBatches: true, batchNumber: 'L1', expiryDate: TODAY }, settings, TODAY), null);
  assert.equal(lotInputError({ trackBatches: true, batchNumber: 'L1', expiryDate: '2027-02-30' }, settings, TODAY), 'invalid_date');
  assert.equal(
    lotInputError({ trackBatches: true, batchNumber: 'L1', mfgDate: '2027-06-01', expiryDate: '2027-05-01' }, settings, TODAY),
    'invalid_date',
  );
  assert.equal(
    lotInputError({ trackBatches: true, batchNumber: 'L1', mfgDate: '2026-12-06', expiryDate: '2028-01-01' }, settings, TODAY),
    'invalid_date',
  );
});

test('an existing lot takes more units only with matching dates', () => {
  const lot = { mfgDate: '2026-01-01', expiryDate: '2027-01-01' };
  assert.ok(lotDatesMatch(lot, {}));
  assert.ok(lotDatesMatch(lot, { expiryDate: '2027-01-01' }));
  assert.ok(!lotDatesMatch(lot, { expiryDate: '2027-01-02' }));
  assert.ok(!lotDatesMatch(lot, { mfgDate: '2026-01-02' }));
  assert.ok(!lotDatesMatch({ mfgDate: null, expiryDate: null }, { expiryDate: '2027-01-01' }));
});

test('import rows are checked before anything is applied', () => {
  const plain = { trackBatches: false };
  const tracked = { trackBatches: true };
  assert.equal(importRowError({ sku: 'X', quantity: 1 }, undefined, 'receive', settings, TODAY), 'unknown_sku');
  assert.equal(importRowError({ sku: 'X', quantity: 0 }, plain, 'receive', settings, TODAY), 'invalid_quantity');
  assert.equal(importRowError({ sku: 'X', quantity: 0 }, plain, 'count', settings, TODAY), null);
  assert.equal(importRowError({ sku: 'X', quantity: -1 }, plain, 'count', settings, TODAY), 'invalid_quantity');
  assert.equal(importRowError({ sku: 'X', quantity: 2.5 }, plain, 'count', settings, TODAY), 'invalid_quantity');
  assert.equal(importRowError({ sku: 'X', quantity: 3, batchNumber: 'ignored' }, plain, 'receive', settings, TODAY), null);
  assert.equal(importRowError({ sku: 'X', quantity: 3 }, tracked, 'count', settings, TODAY), 'batch_required');
  assert.equal(importRowError({ sku: 'X', quantity: 3, batchNumber: 'L1' }, tracked, 'count', settings, TODAY), null);
  assert.equal(
    importRowError({ sku: 'X', quantity: 3, batchNumber: 'L1', expiryDate: '31/12/2027' }, tracked, 'count', settings, TODAY),
    'invalid_date',
  );
  assert.equal(importRowError({ sku: 'X', quantity: 3, batchNumber: 'L1' }, tracked, 'receive', settings, TODAY), 'expiry_required');
  assert.equal(
    importRowError({ sku: 'X', quantity: 3, batchNumber: 'L1', expiryDate: '2027-12-31' }, tracked, 'receive', settings, TODAY),
    null,
  );
});

test('a count file may name each SKU and lot once', () => {
  const dup = duplicateCountRows([
    { sku: 'A', quantity: 1 },
    { sku: 'B', quantity: 1, batchNumber: 'L1' },
    { sku: 'a ', quantity: 2 },
    { sku: 'B', quantity: 1, batchNumber: 'L2' },
    { sku: 'B', quantity: 1, batchNumber: 'l1' },
  ]);
  assert.deepEqual([...dup], [2, 4]);
});

// ---------- CSV ----------

test('CSV cells are quoted per RFC 4180 and guarded against formula injection', () => {
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell(42), '42');
  assert.equal(csvCell(-3), '-3'); // numbers are data, not formulas
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('\tcmd'), "'\tcmd");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('line\nbreak'), '"line\nbreak"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
});

test('a CSV file has a header row and CRLF line ends', () => {
  assert.equal(
    toCsv(
      ['sku', 'on_hand'],
      [
        ['A-1', 3],
        ['=B', null],
      ],
    ),
    "sku,on_hand\r\nA-1,3\r\n'=B,\r\n",
  );
});

// ---------- list helpers ----------

test('cursors round-trip and reject anything we did not issue', () => {
  const c = encodeCursor(['Title, with comma', 2, 'f3a1b2c4-0000-4000-8000-000000000000']);
  assert.deepEqual(decodeCursor(c, 3), ['Title, with comma', 2, 'f3a1b2c4-0000-4000-8000-000000000000']);
  assert.equal(decodeCursor(c, 2), null);
  assert.equal(decodeCursor('not-base64!!', 3), null);
  assert.equal(decodeCursor(Buffer.from('{"a":1}').toString('base64url'), 1), null);
  assert.equal(decodeCursor(Buffer.from('[{"x":1}]').toString('base64url'), 1), null);
  assert.equal(decodeCursor(undefined, 3), null);
});

test('page limit defaults to 50 and is clamped to 1–200', () => {
  assert.equal(pageLimit(undefined), 50);
  assert.equal(pageLimit('abc'), 50);
  assert.equal(pageLimit('10'), 10);
  assert.equal(pageLimit('0'), 1);
  assert.equal(pageLimit('5000'), 200);
  assert.equal(pageLimit(25), 25);
});

test('variant title is null for a single-variant product', () => {
  assert.equal(variantTitleOf(['Standard', null, null], 1), null);
  assert.equal(variantTitleOf(['Large', 'Blue', null], 2), 'Large / Blue');
  assert.equal(variantTitleOf([null, ' ', null], 3), null);
});

// ---------- orders ----------

test('what an order holds in stock decides release vs restock on cancel', () => {
  assert.equal(orderStockState('pending'), 'reserved');
  assert.equal(orderStockState('cod_pending'), 'reserved');
  assert.equal(orderStockState('paid'), 'committed');
  assert.equal(orderStockState('partially_refunded'), 'committed');
  assert.equal(orderStockState('refunded'), 'committed');
  assert.equal(orderStockState('voided'), 'none');
  assert.equal(orderStockState('failed'), 'none');
});

test('a late payment reports only the lines it could not cover', () => {
  assert.deepEqual(
    shortfallOf([
      { orderItemId: 'a', variantId: 'v1', ordered: 3, reserved: 3 },
      { orderItemId: 'b', variantId: 'v2', ordered: 4, reserved: 1 },
    ]),
    [{ orderItemId: 'b', variantId: 'v2', ordered: 4, reserved: 1, short: 3 }],
  );
});

test('a line short after a late payment holds, and so commits, releases and restocks, only what it got', () => {
  assert.equal(heldUnits({ quantity: 4 }), 4);
  assert.equal(heldUnits({ quantity: 4, stockShortQty: 0 }), 4);
  assert.equal(heldUnits({ quantity: 4, stockShortQty: 3 }), 1);
  assert.equal(heldUnits({ quantity: 4, stockShortQty: 4 }), 0);
  // Never negative, and a nonsense negative shortfall does not inflate the line.
  assert.equal(heldUnits({ quantity: 2, stockShortQty: 5 }), 0);
  assert.equal(heldUnits({ quantity: 2, stockShortQty: -1 }), 2);
  assert.equal(heldUnits({ quantity: 3, stockShortQty: null }), 3);
});

test('late payment arithmetic: reserved + short = ordered, and the order releases exactly what it reserved', () => {
  // 5 ordered, 2 available again after expiry: the line stores 3 short.
  const [line] = shortfallOf([{ orderItemId: 'a', variantId: 'v', ordered: 5, reserved: 2 }]);
  assert.equal(line!.short, 3);
  const held = heldUnits({ quantity: 5, stockShortQty: line!.short });
  assert.equal(held, 2);
  // A level with this order's 2 units plus 4 reserved by others: cancelling releases 2, not 5.
  let level: StockFigures = { onHand: 10, available: 4, committed: 6, unavailable: 0 };
  const takes = planAll([{ capacity: level.committed }], held, 'insufficient_committed');
  assert.deepEqual(
    takes.map((t) => t.quantity),
    [2],
  );
  level = applyDeltas(level, kindDeltas('release', held));
  assert.deepEqual(level, { onHand: 10, available: 6, committed: 4, unavailable: 0 });
  assert.ok(invariant(level));
});

test('commit and release must find every unit they are asked for', () => {
  const places = [{ capacity: 2 }, { capacity: 3 }];
  assert.deepEqual(
    planAll(places, 4, 'insufficient_committed').map((t) => t.quantity),
    [2, 2],
  );
  assert.deepEqual(planAll(places, 0, 'insufficient_committed'), []);
  // Fewer held than asked: nothing is planned and the error names what was there.
  assert.throws(
    () => planAll(places, 6, 'insufficient_committed', { variantId: 'v1' }),
    (err: unknown) =>
      err instanceof InventoryError &&
      err.code === 'insufficient_committed' &&
      err.status === 409 &&
      err.details.variantId === 'v1' &&
      err.details.requested === 6 &&
      err.details.held === 5,
  );
  // Negative capacities (legacy rows already off) count as nothing.
  assert.throws(() => planAll([{ capacity: -3 }, { capacity: 1 }], 2, 'insufficient_committed'), InventoryError);
});

test('the product form applies the change the user typed, not the figure it loaded', () => {
  // Loaded 10, typed 12: +2, whatever orders did meanwhile.
  assert.equal(productFormDelta(10, 12, 10), 2);
  assert.equal(productFormDelta(7, 12, 10), 2); // 3 sold while the form was open: they stay sold
  // Loaded 10, typed 4: −6 is fine while at least 6 are still available.
  assert.equal(productFormDelta(10, 4, 10), -6);
  assert.equal(productFormDelta(6, 4, 10), -6);
  // ...but not when orders took them: refused (stock_changed), not clamped.
  assert.equal(productFormDelta(5, 4, 10), null);
  assert.equal(productFormDelta(0, 0, 3), null);
  // No change typed: nothing to apply, even if stock moved.
  assert.equal(productFormDelta(2, 10, 10), 0);
  assert.equal(inventoryErrorStatus('stock_changed'), 409);
});

// ---------- errors and routes ----------

test('inventory errors map to 400, 404 or 409', () => {
  assert.equal(inventoryErrorStatus('batch_required'), 400);
  assert.equal(inventoryErrorStatus('batch_expired'), 400);
  assert.equal(inventoryErrorStatus('same_location'), 400);
  assert.equal(inventoryErrorStatus('variant_not_found'), 404);
  assert.equal(inventoryErrorStatus('insufficient_available'), 409);
  assert.equal(inventoryErrorStatus('batches_hold_stock'), 409);
  assert.equal(inventoryErrorStatus('location_has_stock'), 409);
  const err = new InventoryError('insufficient_available', { available: 2 });
  assert.equal(err.status, 409);
  assert.deepEqual(err.body(), { error: 'insufficient_available', available: 2 });
});

test('a goods-in refusal names the 0-based line it is about; location refusals name none', () => {
  const lineErr = withReceiveLine(new InventoryError('batch_required', { variantId: 'v1' }), 2);
  assert.equal(lineErr.status, 400);
  assert.deepEqual(lineErr.body(), { error: 'batch_required', variantId: 'v1', line: 2 });
  assert.deepEqual(withReceiveLine(new InventoryError('batch_dates_mismatch', { batchNumber: 'L1' }), 0).body(), {
    error: 'batch_dates_mismatch',
    batchNumber: 'L1',
    line: 0,
  });
  const inactive = new InventoryError('location_inactive', { locationId: 'l1' });
  assert.equal(withReceiveLine(inactive, 3), inactive);
  assert.deepEqual(withReceiveLine(new InventoryError('location_not_found'), 1).body(), { error: 'location_not_found' });
});

test('the inventory API has every contract endpoint with its permission', async () => {
  const app = Fastify();
  const routes = new Map<string, unknown>();
  app.addHook('onRoute', (r) => {
    const methods = Array.isArray(r.method) ? r.method : [r.method];
    for (const m of methods) routes.set(`${m} ${r.url}`, (r.config as { permission?: unknown } | undefined)?.permission);
  });
  await app.register(inventoryAdminRoutes);
  await app.ready();
  await app.close();
  const contract: Record<string, string> = {
    'GET /v1/admin/inventory': 'inventory.read',
    'GET /v1/admin/inventory/:variantId': 'inventory.read',
    'PATCH /v1/admin/inventory/:variantId': 'inventory.adjust',
    'GET /v1/admin/inventory/movements': 'inventory.read',
    'POST /v1/admin/inventory/receive': 'inventory.receive',
    'POST /v1/admin/inventory/adjust': 'inventory.adjust',
    'POST /v1/admin/inventory/transfer': 'inventory.transfer',
    'GET /v1/admin/inventory/batches': 'inventory.read',
    'PATCH /v1/admin/inventory/batches/:id': 'inventory.adjust',
    'GET /v1/admin/inventory/batches/:id/orders': 'inventory.recall',
    'GET /v1/admin/inventory/export': 'inventory.read',
    'POST /v1/admin/inventory/import': 'inventory.adjust',
    'GET /v1/admin/inventory/settings': 'settings.read',
    'PUT /v1/admin/inventory/settings': 'inventory.settings',
    'GET /v1/admin/locations': 'inventory.read',
    'POST /v1/admin/locations': 'location.manage',
    'PATCH /v1/admin/locations/:id': 'location.manage',
  };
  for (const [route, permission] of Object.entries(contract)) {
    assert.equal(routes.get(route), permission, route);
  }
});
