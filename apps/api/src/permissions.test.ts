import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { schema } from '@store/db';
import { adminRoutes } from './routes/admin';
import { PERMISSIONS, STAFF_ROLES, can, isPermission, type Permission } from './lib/permissions';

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
  for (const p of Object.keys(PERMISSIONS) as Permission[]) assert.equal(can('owner', p), true, p);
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
  test(`staff cannot ${p}`, () => assert.equal(can('staff', p), false));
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
  test(`staff can ${p}`, () => assert.equal(can('staff', p), true));
}

test('manager cannot manage staff or payment/delivery settings, can do the rest', () => {
  assert.equal(can('manager', 'staff.manage'), false);
  assert.equal(can('manager', 'settings.payment'), false);
  for (const p of Object.keys(PERMISSIONS) as Permission[]) {
    if (p === 'staff.manage' || p === 'settings.payment') continue;
    assert.equal(can('manager', p), true, p);
  }
});

test('unknown or missing roles are denied', () => {
  assert.equal(can(null, 'self.use'), false);
  assert.equal(can('', 'self.use'), false);
  assert.equal(can('admin', 'order.read'), false);
});
