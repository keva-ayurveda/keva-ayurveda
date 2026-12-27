import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_FLAGS, FEATURE_FLAG_KEYS, resolveFeatureFlags } from '@store/core';

const defaults = () => Object.fromEntries(FEATURE_FLAG_KEYS.map((k) => [k, FEATURE_FLAGS[k].defaultEnabled]));

test('declared flags take their default when the table has no row', () => {
  assert.deepEqual(resolveFeatureFlags([]), defaults());
});

test('every flag is opt-in: features ship off until a store turns them on', () => {
  for (const key of FEATURE_FLAG_KEYS) {
    assert.equal(FEATURE_FLAGS[key].defaultEnabled, false, key);
    assert.equal(resolveFeatureFlags([])[key], false, key);
  }
});

test('a stored row wins over the default; unknown keys are ignored', () => {
  const flags = resolveFeatureFlags([
    { key: 'cod', enabled: true },
    { key: 'not_a_flag', enabled: true },
  ]);
  assert.deepEqual(flags, { ...defaults(), cod: true });
  assert.equal('not_a_flag' in flags, false);
});

test('appointments is declared and off by default (the website booking form is opt-in)', () => {
  assert.equal(FEATURE_FLAG_KEYS.includes('appointments'), true);
  assert.equal(resolveFeatureFlags([]).appointments, false);
  assert.equal(resolveFeatureFlags([{ key: 'appointments', enabled: true }]).appointments, true);
});

test('checkout_sign_in is declared and off by default (guests can order until a store turns it on)', () => {
  assert.equal(FEATURE_FLAG_KEYS.includes('checkout_sign_in'), true);
  assert.equal(resolveFeatureFlags([]).checkout_sign_in, false);
});

test('prescriptions is declared and off by default (admin page and uploads)', () => {
  assert.equal(FEATURE_FLAG_KEYS.includes('prescriptions'), true);
  assert.equal(resolveFeatureFlags([]).prescriptions, false);
});
