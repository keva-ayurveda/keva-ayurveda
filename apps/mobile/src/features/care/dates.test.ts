/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextDays } from './dates';

test('starts today in India time, even late at night UTC', () => {
  // 20:00 UTC on 13 Dec is 01:30 on 14 Dec in India.
  const days = nextDays(3, new Date('2026-12-13T20:00:00Z'));
  assert.deepEqual(
    days.map((d) => d.iso),
    ['2026-12-14', '2026-12-15', '2026-12-16'],
  );
  assert.equal(days[0]!.weekday, 'Today');
  assert.equal(days[1]!.weekday, 'Tmrw');
  assert.equal(days[2]!.weekday, 'Wed');
});

test('crosses month and year ends', () => {
  const days = nextDays(3, new Date('2026-12-31T06:00:00Z'));
  assert.deepEqual(
    days.map((d) => `${d.day} ${d.month}`),
    ['31 Dec', '1 Jan', '2 Jan'],
  );
  assert.equal(days[1]!.iso, '2027-01-01');
});
