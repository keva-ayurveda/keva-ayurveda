import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { schema } from '@store/db';
import { adminRoutes } from './routes/admin';
import {
  PERMISSIONS,
  PERMISSION_TABS,
  STAFF_ROLES,
  can,
  cleanTabs,
  effectiveTabs,
  isPermission,
  roleCan,
  type Permission,
} from './lib/permissions';
import { isAdminTabId } from '@store/core';

/**
 * Runs without a database or Supabase: the admin plugin only touches them inside handlers, so it
 * can be registered on a bare Fastify instance and its routes read back through onRoute.
 */
async function collectAdminRoutes(): Promise<{ method: string; url: string; permission: unknown }[]> {
  const app = Fastify();
  const routes: { method: string; url: string; permission: unknown }[] = [];
  app.addHook('onRoute', (r) => {
    const methods = Array.isArray(r.method) ? r.method : [r.method];
    for (const method of methods) {
      routes.push({ method, url: r.url, permission: (r.config as { permission?: unknown } | undefined)?.permission });
    }
  });
  await app.register(adminRoutes);
  await app.ready();
  await app.close();
  return routes;
}

test('every /v1/admin route declares a permission that exists in the map', async () => {
  const routes = await collectAdminRoutes();
  const admin = routes.filter((r) => r.url.startsWith('/v1/admin'));
  assert.ok(admin.length > 40, `expected the full admin surface, got ${admin.length} routes`);
  const missing = admin.filter((r) => !isPermission(r.permission)).map((r) => `${r.method} ${r.url}`);
  assert.deepEqual(missing, []);
});

test('compliance and shortfall routes declare the permission the contract gives them', async () => {
  const routes = await collectAdminRoutes();
  const permissionOf = (method: string, url: string) => routes.find((r) => r.method === method && r.url === url)?.permission;
  // The prescription gate is an owner decision, like the tax settings (store-operations §4).
  assert.equal(permissionOf('PUT', '/v1/admin/prescriptions/settings'), 'settings.payment');
  assert.equal(permissionOf('GET', '/v1/admin/prescriptions/settings'), 'settings.read');
  // Reserving a late payment's missing units again is part of getting the order shipped (§1).
  assert.equal(permissionOf('POST', '/v1/admin/orders/:id/stock-shortfall/reserve'), 'order.ship');
  // Which WhatsApp order updates send: owners and managers, like the returns policy.
  assert.equal(permissionOf('GET', '/v1/admin/whatsapp/order-events'), 'settings.read');
  assert.equal(permissionOf('PUT', '/v1/admin/whatsapp/order-events'), 'settings.manage');
  // Appointments: every role reads (to call customers back); owners and managers confirm and close.
  assert.equal(permissionOf('GET', '/v1/admin/appointments'), 'appointment.read');
  assert.equal(permissionOf('PATCH', '/v1/admin/appointments/:id'), 'appointment.manage');
  // The WhatsApp menu and reminder settings: read by all, changed by owners and managers.
  assert.equal(permissionOf('GET', '/v1/admin/whatsapp-bot/flow'), 'settings.read');
  assert.equal(permissionOf('PUT', '/v1/admin/whatsapp-bot/flow'), 'settings.manage');
  assert.equal(permissionOf('GET', '/v1/admin/whatsapp/reminders'), 'settings.read');
  assert.equal(permissionOf('PUT', '/v1/admin/whatsapp/reminders'), 'settings.manage');
});

test('yoga admin routes declare the permission the contract gives them', async () => {
  const routes = await collectAdminRoutes();
  const permissionOf = (method: string, url: string) => routes.find((r) => r.method === method && r.url === url)?.permission;
  assert.equal(permissionOf('GET', '/v1/admin/yoga/courses'), 'yoga.read');
  assert.equal(permissionOf('GET', '/v1/admin/yoga/categories'), 'yoga.read');
  assert.equal(permissionOf('POST', '/v1/admin/yoga/courses'), 'yoga.manage');
  assert.equal(permissionOf('PATCH', '/v1/admin/yoga/courses/:id'), 'yoga.manage');
  assert.equal(permissionOf('DELETE', '/v1/admin/yoga/courses/:id'), 'yoga.manage');
  assert.equal(permissionOf('GET', '/v1/admin/yoga/payments'), 'yoga.read');
  assert.equal(permissionOf('POST', '/v1/admin/yoga/enrolments/:id/aureva/resend'), 'yoga.manage');
  assert.equal(permissionOf('POST', '/v1/admin/yoga/enrolments/:id/cancel'), 'yoga.manage');
  // Removed with the lessons, enrolment access and the challenge.
  for (const [m, u] of [
    ['PUT', '/v1/admin/yoga/courses/:id/lessons'],
    ['PUT', '/v1/admin/yoga/courses/:id/prices'],
    ['GET', '/v1/admin/yoga/enrolments'],
    ['POST', '/v1/admin/yoga/enrolments/:id/access'],
    ['GET', '/v1/admin/yoga/challenge/runs'],
    ['GET', '/v1/admin/yoga/challenge/runs/:id/checkins'],
  ] as const)
    assert.equal(permissionOf(m, u), undefined);
  assert.equal(isPermission('yoga.health'), false);
  assert.equal(isPermission('yoga.read'), true);
  assert.equal(isPermission('yoga.manage'), true);
});

test('the admin plugin refuses to register a route without a permission', async () => {
  const app: FastifyInstance = Fastify();
  await assert.rejects(async () => {
    await app.register(async (child) => {
      await adminRoutes(child);
      child.get('/v1/admin/forgotten', async () => ({ ok: true }));
    });
    await app.ready();
  }, /must declare config\.permission/);
  await app.close().catch(() => {});
});

test('the role list matches the staff_role enum in the schema', () => {
  assert.deepEqual([...STAFF_ROLES].sort(), [...schema.staffRole.enumValues].sort());
});

test('owner can do everything', () => {
  for (const p of Object.keys(PERMISSIONS) as Permission[]) assert.equal(roleCan('owner', p), true, p);
});

const STAFF_DENIED: Permission[] = [
  'order.refund',
  'order.cancel',
  'order.unship',
  'discount.manage',
  'product.create',
  'product.update',
  'product.delete',
  'collection.manage',
  'collection.delete',
  'content.publish',
  'content.delete',
  'review.moderate',
  'review.delete',
  'return.decide',
  'settings.manage',
  'settings.payment',
  'staff.read',
  'staff.manage',
  'audit.read',
  'inventory.adjust',
  'location.manage',
  'report.read',
  'prescription.read',
  'prescription.review',
  'appointment.manage',
  'yoga.manage',
];

for (const p of STAFF_DENIED) {
  test(`staff cannot ${p}`, () => assert.equal(roleCan('staff', p), false));
}

const STAFF_ALLOWED: Permission[] = [
  'self.use',
  'catalog.read',
  'order.read',
  'order.ship',
  'order.deliver',
  'order.notify',
  'customer.read',
  'return.read',
  'return.receive',
  'discount.read',
  'settings.read',
  'content.read',
  'review.read',
  'appointment.read',
  'yoga.read',
];

for (const p of STAFF_ALLOWED) {
  test(`staff can ${p}`, () => assert.equal(roleCan('staff', p), true));
}

test('manager cannot manage staff or payment/delivery settings, can do the rest', () => {
  assert.equal(roleCan('manager', 'staff.manage'), false);
  assert.equal(roleCan('manager', 'settings.payment'), false);
  for (const p of Object.keys(PERMISSIONS) as Permission[]) {
    if (p === 'staff.manage' || p === 'settings.payment') continue;
    assert.equal(roleCan('manager', p), true, p);
  }
});

test('unknown or missing roles are denied', () => {
  assert.equal(roleCan(null, 'self.use'), false);
  assert.equal(roleCan('', 'self.use'), false);
  assert.equal(roleCan('admin', 'order.read'), false);
});

// ---- Tab access (docs/staff-access.md) ----

test('every permission has a tab list, and every listed tab exists', () => {
  for (const p of Object.keys(PERMISSIONS) as Permission[]) {
    const tabs = PERMISSION_TABS[p];
    assert.ok(Array.isArray(tabs), `${p} has no tab list`);
    for (const t of tabs) assert.ok(isAdminTabId(t), `${p}: unknown tab ${t}`);
  }
  // Only the member's own session is tab-free.
  const tabFree = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => PERMISSION_TABS[p].length === 0);
  assert.deepEqual(tabFree, ['self.use']);
});

test('can: role and tab must both allow it', () => {
  const m = { role: 'manager', tabs: ['content'] };
  assert.equal(can(m, 'content.publish'), true);
  assert.equal(can(m, 'order.refund'), false);
  assert.equal(can(m, 'order.read'), false);
  // Tab on, role too low.
  assert.equal(can({ role: 'staff', tabs: ['content'] }, 'content.publish'), false);
});

test('can: owners ignore tabs', () => {
  assert.equal(can({ role: 'owner', tabs: [] }, 'order.refund'), true);
  assert.equal(can({ role: 'owner', tabs: ['content'] }, 'staff.manage'), true);
});

test('can: null tabs behaves exactly as the role alone', () => {
  for (const role of STAFF_ROLES) {
    for (const p of Object.keys(PERMISSIONS) as Permission[]) {
      assert.equal(can({ role, tabs: null }, p), roleCan(role, p), `${role} ${p}`);
    }
  }
});

test('can: own session needs no tab; no tabs means nothing else', () => {
  const none = { role: 'manager', tabs: [] };
  assert.equal(can(none, 'self.use'), true);
  assert.equal(can(none, 'catalog.read'), false);
});

test('can: unknown roles stay denied whatever the tabs', () => {
  assert.equal(can({ role: null, tabs: null }, 'self.use'), false);
  assert.equal(can({ role: 'admin', tabs: null }, 'order.read'), false);
});

test('effectiveTabs: what the sidebar shows', () => {
  const staffAll = effectiveTabs({ role: 'staff', tabs: null });
  for (const hidden of ['dashboard', 'prescriptions', 'staff', 'settings']) {
    assert.ok(!staffAll.includes(hidden as never), `staff should not see ${hidden}`);
  }
  assert.ok(staffAll.includes('orders'));
  assert.deepEqual(effectiveTabs({ role: 'manager', tabs: ['orders'] }), ['orders']);
  assert.deepEqual(effectiveTabs({ role: 'manager', tabs: [] }), []);
  // Sidebar order, not the order stored.
  assert.deepEqual(effectiveTabs({ role: 'manager', tabs: ['content', 'orders'] }), ['orders', 'content']);
  assert.equal(effectiveTabs({ role: 'owner', tabs: [] }).includes('staff'), true);
});

test('cleanTabs drops unknown ids and keeps null', () => {
  assert.deepEqual(cleanTabs(['orders', 'nope']), ['orders']);
  assert.equal(cleanTabs(null), null);
});

test('feature flags are readable by every member (the sidebar needs them)', async () => {
  const routes = await collectAdminRoutes();
  const r = routes.find((x) => x.method === 'GET' && x.url === '/v1/admin/feature-flags');
  assert.equal(r?.permission, 'self.use');
});

// ---- Keva: the blog team (Role: Manager, Tabs: Blog) ----

test('blog team runs the whole blog and nothing else', () => {
  const team = { role: 'manager', tabs: ['blog'] };
  for (const p of ['blog.read', 'blog.publish', 'blog.delete'] as const) assert.equal(can(team, p), true, p);
  for (const p of ['order.read', 'customer.read', 'content.publish', 'settings.read', 'catalog.read'] as const) {
    assert.equal(can(team, p), false, p);
  }
  assert.deepEqual(effectiveTabs(team), ['blog']);
});

test('blog permissions belong to the blog tab only', () => {
  for (const p of ['blog.read', 'blog.publish', 'blog.delete'] as const) assert.deepEqual(PERMISSION_TABS[p], ['blog']);
});

test('blog admin routes declare blog.* permissions', async () => {
  const app = Fastify();
  const perms = new Set<unknown>();
  app.addHook('onRoute', (r) => {
    if (r.url.startsWith('/v1/admin/blog')) perms.add((r.config as { permission?: unknown } | undefined)?.permission);
  });
  const { blogAdminRoutes } = await import('./routes/blog');
  await app.register(blogAdminRoutes);
  await app.ready();
  await app.close();
  assert.deepEqual([...perms].sort(), ['blog.delete', 'blog.publish', 'blog.read']);
});

// ---- Review fixes: a permission shared by two tabs opens every route that declares it, so each
// cross-screen need gets its own permission instead. ----

test('one tab never reaches another tab\'s routes through a shared permission', async () => {
  const routes = await collectAdminRoutes();
  const permissionOf = (method: string, url: string) =>
    routes.find((r) => r.method === method && r.url === url)?.permission as Permission;
  const inventory = { role: 'manager', tabs: ['inventory'] };
  const returns = { role: 'manager', tabs: ['returns'] };
  const products = { role: 'manager', tabs: ['products'] };

  // Inventory: its recall list and its own settings, but no orders and no store settings.
  assert.equal(can(inventory, permissionOf('GET', '/v1/admin/inventory/batches/:id/orders')), true);
  assert.equal(can(inventory, permissionOf('PUT', '/v1/admin/inventory/settings')), true);
  assert.equal(can(inventory, permissionOf('GET', '/v1/admin/orders')), false);
  assert.equal(can(inventory, permissionOf('GET', '/v1/admin/orders/:id')), false);
  assert.equal(can(inventory, permissionOf('PATCH', '/v1/admin/settings')), false);
  assert.equal(can(inventory, permissionOf('PUT', '/v1/admin/whatsapp-bot/flow')), false);

  // Returns: settle a return, never refund an arbitrary order.
  assert.equal(can(returns, permissionOf('POST', '/v1/admin/returns/:id/refund')), true);
  assert.equal(can(returns, permissionOf('POST', '/v1/admin/orders/:id/refund')), false);

  // Products: create a collection from the product editor, not edit existing ones.
  assert.equal(can(products, permissionOf('POST', '/v1/admin/collections')), true);
  assert.equal(can(products, permissionOf('PATCH', '/v1/admin/collections/:id')), false);
});
