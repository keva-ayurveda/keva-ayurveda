import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_FLAGS, resolveFeatureFlags } from '@store/core';

test('declared flags take their default when the table has no row', () => {
  assert.deepEqual(resolveFeatureFlags([]), {
    cod: FEATURE_FLAGS.cod.defaultEnabled,
    consultation_chat: FEATURE_FLAGS.consultation_chat.defaultEnabled,
  });
});

test('COD ships off until a store turns it on', () => {
  assert.equal(FEATURE_FLAGS.cod.defaultEnabled, false);
  assert.equal(resolveFeatureFlags([]).cod, false);
});

test('a stored row wins over the default; unknown keys are ignored', () => {
  const flags = resolveFeatureFlags([
    { key: 'cod', enabled: true },
    { key: 'not_a_flag', enabled: true },
  ]);
  assert.deepEqual(flags, { cod: true, consultation_chat: false });
  assert.equal('not_a_flag' in flags, false);
});
