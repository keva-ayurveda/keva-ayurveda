import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTabsChange } from './lib/staff-access';

test('unknown tab is refused', () => {
  assert.deepEqual(checkTabsChange({ role: 'manager', tabs: ['orders', 'blogs'] }), {
    ok: false,
    error: 'unknown_tab',
    tab: 'blogs',
  });
});

test('an owner cannot be restricted', () => {
  assert.deepEqual(checkTabsChange({ role: 'owner', tabs: ['orders'] }), { ok: false, error: 'owner_cannot_be_restricted' });
  assert.deepEqual(checkTabsChange({ role: 'owner', tabs: [] }), { ok: false, error: 'owner_cannot_be_restricted' });
  assert.deepEqual(checkTabsChange({ role: 'owner', tabs: null }), { ok: true, tabs: null });
});

test('promoting someone to owner clears their tabs', () => {
  assert.deepEqual(checkTabsChange({ role: 'owner', tabs: undefined, promoting: true }), { ok: true, tabs: null });
});

test('tabs are de-duplicated and put in sidebar order', () => {
  assert.deepEqual(checkTabsChange({ role: 'manager', tabs: ['content', 'orders', 'content'] }), {
    ok: true,
    tabs: ['orders', 'content'],
  });
});

test('no tabs is allowed (own account only)', () => {
  assert.deepEqual(checkTabsChange({ role: 'staff', tabs: [] }), { ok: true, tabs: [] });
});

test('tabs left out means unchanged', () => {
  assert.deepEqual(checkTabsChange({ role: 'manager', tabs: undefined }), { ok: true, tabs: undefined });
});
