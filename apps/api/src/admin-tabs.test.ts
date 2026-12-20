import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_TABS, TAB_TEMPLATES, isAdminTabId } from '@store/core';

test('ADMIN_TABS ids and paths are unique and every sidebar group is used', () => {
  const ids = ADMIN_TABS.map((t) => t.id);
  const paths = ADMIN_TABS.map((t) => t.path);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual([...new Set(ADMIN_TABS.map((t) => t.group))].sort(), [0, 1, 2, 3, 4]);
});

test('isAdminTabId accepts known ids only', () => {
  assert.equal(isAdminTabId('orders'), true);
  assert.equal(isAdminTabId('nope'), false);
  assert.equal(isAdminTabId(42), false);
});

test('every template only names known tabs', () => {
  for (const t of TAB_TEMPLATES) for (const tab of t.tabs) assert.ok(isAdminTabId(tab), `${t.id}: ${tab}`);
});
