import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { adminRoutes } from './routes/admin';
import { activityTypesFor, feedTypes, searchSectionsFor } from './lib/activity-access';

test('activityTypesFor: a content-only member gets no feed types', () => {
  assert.deepEqual(activityTypesFor({ role: 'manager', tabs: ['content'] }), []);
});

test('activityTypesFor: no restriction keeps every type', () => {
  assert.equal(activityTypesFor({ role: 'staff', tabs: null }).length, 8);
});

test('activityTypesFor: orders and reviews only', () => {
  assert.deepEqual(activityTypesFor({ role: 'staff', tabs: ['orders', 'reviews'] }), [
    'order_placed',
    'order_cancelled',
    'review_submitted',
    'message_failed',
  ]);
});

test('feedTypes: an empty allowed list stays empty (never "all")', () => {
  assert.deepEqual(feedTypes([], undefined), []);
  assert.deepEqual(feedTypes([], ['order_placed']), []);
});

test('feedTypes: requested types are narrowed to the allowed ones', () => {
  assert.deepEqual(feedTypes(['review_submitted'], ['order_placed', 'review_submitted']), ['review_submitted']);
  // Nothing requested = every allowed type.
  assert.deepEqual(feedTypes(['review_submitted'], undefined), ['review_submitted']);
  assert.deepEqual(feedTypes(['review_submitted'], []), ['review_submitted']);
});

test('searchSectionsFor follows tabs', () => {
  assert.deepEqual(searchSectionsFor({ role: 'manager', tabs: ['content'] }), {
    products: false,
    collections: false,
    orders: false,
    customers: false,
  });
  assert.deepEqual(searchSectionsFor({ role: 'staff', tabs: ['orders', 'collections'] }), {
    products: false,
    collections: true,
    orders: true,
    customers: false,
  });
  assert.deepEqual(searchSectionsFor({ role: 'owner', tabs: [] }), {
    products: true,
    collections: true,
    orders: true,
    customers: true,
  });
});

test('search is open to every member (sections are filtered inside)', async () => {
  const app = Fastify();
  let permission: unknown;
  app.addHook('onRoute', (r) => {
    if (r.url === '/v1/admin/search' && r.method === 'GET') permission = (r.config as { permission?: unknown }).permission;
  });
  await app.register(adminRoutes);
  await app.ready();
  await app.close();
  assert.equal(permission, 'self.use');
});
