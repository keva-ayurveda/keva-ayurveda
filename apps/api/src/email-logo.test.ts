import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logoSize } from './lib/brand';

test('logoSize: WIDTHxHEIGHT in px; anything else falls back to the 56x56 square', () => {
  assert.deepEqual(logoSize('186x36'), { width: 186, height: 36 });
  assert.deepEqual(logoSize(' 120 X 40 '), { width: 120, height: 40 });
  for (const bad of [undefined, '', 'wide', '186', '9x9', '2000x40']) assert.deepEqual(logoSize(bad), { width: 56, height: 56 });
});
