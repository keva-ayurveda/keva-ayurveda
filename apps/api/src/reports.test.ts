import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_REPORT_DAYS,
  MAX_REPORT_DAYS,
  addDays,
  averageOrderValue,
  daysInclusive,
  isIsoDate,
  istDateOf,
  istDayStart,
  listDays,
  nullableHours,
  previousPeriod,
  resolveReportRange,
  toNumber,
  zeroFillDaily,
} from './lib/report-range';

/** Pure helpers behind GET /v1/admin/reports/summary (docs/store-operations.md §5). */

test('isIsoDate accepts real calendar dates only', () => {
  assert.equal(isIsoDate('2026-12-05'), true);
  assert.equal(isIsoDate('2024-02-29'), true); // leap year
  assert.equal(isIsoDate('2026-02-29'), false);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('2026-13-01'), false);
  assert.equal(isIsoDate('2026-1-5'), false);
  assert.equal(isIsoDate('2026-12-05T00:00:00Z'), false);
  assert.equal(isIsoDate(''), false);
});

test('addDays and daysInclusive do calendar arithmetic across month and year ends', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(daysInclusive('2026-12-05', '2026-12-05'), 1);
  assert.equal(daysInclusive('2026-01-01', '2026-12-31'), 365);
  assert.equal(daysInclusive('2024-01-01', '2024-12-31'), 366);
});

test('istDateOf buckets instants into IST calendar days (UTC+05:30)', () => {
  // 18:29:59 UTC is 23:59:59 IST, the same day; 18:30 UTC is midnight IST, the next day.
  assert.equal(istDateOf(new Date('2026-12-04T18:29:59.999Z')), '2026-12-04');
  assert.equal(istDateOf(new Date('2026-12-04T18:30:00.000Z')), '2026-12-05');
  assert.equal(istDateOf(new Date('2026-12-05T00:00:00.000Z')), '2026-12-05');
  assert.equal(istDateOf(new Date('2026-12-31T19:00:00.000Z')), '2027-01-01');
});

test('istDayStart is local midnight in IST', () => {
  assert.equal(istDayStart('2026-12-05').toISOString(), '2026-12-04T18:30:00.000Z');
  assert.equal(istDayStart('2027-01-01').toISOString(), '2026-12-31T18:30:00.000Z');
  // Round trip: a day's start falls on that day, one millisecond earlier on the day before.
  const start = istDayStart('2026-03-01');
  assert.equal(istDateOf(start), '2026-03-01');
  assert.equal(istDateOf(new Date(start.getTime() - 1)), '2026-02-28');
});

test('listDays lists every day, both ends included', () => {
  assert.deepEqual(listDays('2026-02-27', '2026-03-02'), ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  assert.deepEqual(listDays('2026-12-05', '2026-12-05'), ['2026-12-05']);
  assert.equal(listDays('2024-01-01', '2024-12-31').length, 366);
});

test('previousPeriod is the same length, ending the day before', () => {
  const p = previousPeriod('2026-12-01', '2026-12-07');
  assert.equal(p.from, '2026-11-24');
  assert.equal(p.to, '2026-11-30');
  assert.equal(p.days, 7);
  assert.equal(p.start.toISOString(), '2026-11-23T18:30:00.000Z');
  assert.equal(p.end.toISOString(), '2026-11-30T18:30:00.000Z');
  // A single day compares with the day before it.
  const one = previousPeriod('2026-03-01', '2026-03-01');
  assert.equal(one.from, '2026-02-28');
  assert.equal(one.to, '2026-02-28');
});

test('resolveReportRange defaults to the last 30 IST days, today included', () => {
  // 20:00 UTC on 4 Dec is already 5 Dec in IST.
  const now = new Date('2026-12-04T20:00:00.000Z');
  const r = resolveReportRange({}, now);
  assert.ok(r.ok);
  assert.equal(r.range.to, '2026-12-05');
  assert.equal(r.range.from, '2026-11-06');
  assert.equal(r.range.days, DEFAULT_REPORT_DAYS);
  assert.equal(r.range.start.toISOString(), '2026-11-05T18:30:00.000Z');
  assert.equal(r.range.end.toISOString(), '2026-12-05T18:30:00.000Z');
  assert.equal(r.range.previous.from, '2026-10-07');
  assert.equal(r.range.previous.to, '2026-11-05');
  // The previous period ends exactly where this one starts: no gap, no overlap.
  assert.equal(r.range.previous.end.getTime(), r.range.start.getTime());
});

test('resolveReportRange fills a missing end from the other', () => {
  const now = new Date('2026-12-05T06:00:00.000Z');
  const onlyFrom = resolveReportRange({ from: '2026-12-01' }, now);
  assert.ok(onlyFrom.ok);
  assert.equal(onlyFrom.range.to, '2026-12-05');
  assert.equal(onlyFrom.range.days, 5);

  const onlyTo = resolveReportRange({ to: '2026-06-30' }, now);
  assert.ok(onlyTo.ok);
  assert.equal(onlyTo.range.from, '2026-06-01');
  assert.equal(onlyTo.range.days, 30);
});

test('resolveReportRange refuses backwards and over-long ranges', () => {
  const now = new Date('2026-12-05T06:00:00.000Z');
  assert.deepEqual(resolveReportRange({ from: '2026-12-06', to: '2026-12-05' }, now), {
    ok: false,
    error: 'range_inverted',
    maxDays: MAX_REPORT_DAYS,
  });
  // A from date after today with no `to` runs backwards too.
  assert.equal(resolveReportRange({ from: '2026-12-06' }, now).ok, false);

  const max = resolveReportRange({ from: '2024-01-01', to: '2024-12-31' }, now);
  assert.ok(max.ok);
  assert.equal(max.range.days, MAX_REPORT_DAYS);

  const over = resolveReportRange({ from: '2024-01-01', to: '2025-01-01' }, now);
  assert.equal(over.ok, false);
  assert.equal(!over.ok && over.error, 'range_too_long');
});

test('zeroFillDaily returns every day in order and ignores stray rows', () => {
  const days = listDays('2026-12-01', '2026-12-04');
  const filled = zeroFillDaily(days, [
    { date: '2026-12-03', netAmount: 4500, orders: 2 },
    { date: '2026-12-01', netAmount: -1200, orders: 0 }, // a refund-only day goes negative
    { date: '2026-11-30', netAmount: 999, orders: 9 }, // outside the range
  ]);
  assert.deepEqual(filled, [
    { date: '2026-12-01', netAmount: -1200, orders: 0 },
    { date: '2026-12-02', netAmount: 0, orders: 0 },
    { date: '2026-12-03', netAmount: 4500, orders: 2 },
    { date: '2026-12-04', netAmount: 0, orders: 0 },
  ]);
  assert.deepEqual(zeroFillDaily([], []), []);
});

test('averageOrderValue rounds to whole paise and never divides by zero', () => {
  assert.equal(averageOrderValue(0, 0), 0);
  assert.equal(averageOrderValue(150000, 0), 0);
  assert.equal(averageOrderValue(100000, 3), 33333);
  assert.equal(averageOrderValue(100001, 2), 50001); // 50000.5 rounds half up
  assert.equal(averageOrderValue(250000, 4), 62500);
});

test('nullableHours keeps "nothing measured" apart from zero and rounds to a hundredth', () => {
  assert.equal(nullableHours(null), null);
  assert.equal(nullableHours(undefined), null);
  assert.equal(nullableHours(''), null);
  assert.equal(nullableHours('abc'), null);
  assert.equal(nullableHours(0), 0);
  // a reply made 2.7 minutes after the request must not flatten to 0 h
  assert.equal(nullableHours('0.0442745893055556'), 0.04);
  assert.equal(nullableHours('2.3456'), 2.35);
  assert.equal(nullableHours(26.96), 26.96);
});

test('toNumber reads Postgres bigint/numeric strings', () => {
  assert.equal(toNumber('12345678901'), 12345678901);
  assert.equal(toNumber('-250'), -250);
  assert.equal(toNumber(7), 7);
  assert.equal(toNumber(null), 0);
  assert.equal(toNumber(undefined), 0);
  assert.equal(toNumber('not a number'), 0);
});
