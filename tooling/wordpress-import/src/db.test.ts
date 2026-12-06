import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideAction } from './db';

test('re-runs touch a post only when WordPress changed it after the row was last written', () => {
  const row = { updatedAt: new Date('2026-10-04T02:00:00Z') };
  assert.equal(decideAction(undefined, '2026-10-04T02:00:00.000Z'), 'create');
  assert.equal(decideAction(row, '2026-10-04T02:00:00.000Z'), 'unchanged');
  assert.equal(decideAction(row, '2026-10-05T00:00:00.000Z'), 'update');
  // Edited in admin after the import: updated_at is newer than WordPress, so it is left alone.
  assert.equal(decideAction({ updatedAt: new Date('2026-12-01T00:00:00Z') }, '2026-10-05T00:00:00.000Z'), 'unchanged');
  assert.equal(decideAction(row, '2026-10-04T02:00:00.000Z', true), 'update');
});
