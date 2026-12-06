import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carrierUnavailable, fallback, fromCarrier, resolveServiceability } from './lib/serviceability';
import type { PincodeServiceability } from './lib/delhivery';

/**
 * Cash on delivery follows the delivery partner's per-PIN COD flag (COM-10). Pure helpers only:
 * no carrier call is made here.
 */

const pc = (over: Partial<PincodeServiceability> = {}): PincodeServiceability => ({
  pin: 495001,
  city: 'BILASPUR-CG',
  district: 'Bilaspur',
  stateCode: 'CG',
  cod: true,
  prepaid: true,
  pickup: true,
  ...over,
});

test('the carrier’s COD flag decides COD at a PIN', () => {
  const both = fromCarrier('495001', pc());
  assert.equal(both.cod, true);
  assert.equal(both.prepaid, true);
  assert.equal(both.serviceable, true);
  assert.equal(both.source, 'delhivery');

  const prepaidOnly = fromCarrier('495001', pc({ cod: false }));
  assert.equal(prepaidOnly.cod, false, 'no COD where the carrier does not collect cash');
  assert.equal(prepaidOnly.serviceable, true);
});

test('a PIN the carrier does not serve takes neither mode', () => {
  const none = fromCarrier('000000', null);
  assert.deepEqual([none.serviceable, none.cod, none.prepaid], [false, false, false]);
});

test('carrier answer is tidied for the form', () => {
  const r = fromCarrier('495001', pc());
  assert.equal(r.city, 'Bilaspur');
  assert.ok(r.state, 'state code resolved to a name');
});

test('carrier configured but unreachable: prepaid stays open, COD is withheld', () => {
  const r = carrierUnavailable('560001');
  assert.equal(r.serviceable, true);
  assert.equal(r.prepaid, true);
  assert.equal(r.cod, false);
  assert.equal(r.source, 'fallback');
});

test('no carrier configured: every valid PIN takes every mode (store COD setting and cap still apply)', () => {
  const r = fallback('560001');
  assert.deepEqual([r.serviceable, r.cod, r.prepaid], [true, true, true]);
});

test('an invalid PIN is never serviceable', async () => {
  const r = await resolveServiceability('12345');
  assert.deepEqual([r.serviceable, r.cod, r.prepaid], [false, false, false]);
});
