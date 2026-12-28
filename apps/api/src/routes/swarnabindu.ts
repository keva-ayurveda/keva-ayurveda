import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditAfter } from '../lib/audit';
import { requireRoutePermission, requireStaff } from '../lib/auth';
import { FOREIGN_MEDIA_ERROR, foreignMediaUrls } from '../lib/media-url';
import { isPermission } from '../lib/permissions';
import { SWARNABINDU_KEY, posterMediaUrls, readSwarnabindu, swarnabinduInput, swarnabinduYear } from '../lib/swarnabindu';

/**
 * Swarnabindu Prashana dates (Keva-owned; see SWARNABINDU.md).
 *
 * Public:  GET /v1/swarnabindu        the year's dates and poster; 404 until saved in the admin (the storefront then
 *                                     shows its built-in dates)
 * Admin:   GET /v1/admin/swarnabindu  what is saved (or null)
 *          PUT /v1/admin/swarnabindu  save the dates and poster (content.publish)
 */
export async function swarnabinduRoutes(app: FastifyInstance) {
  app.get('/v1/swarnabindu', async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [row] = await db
      .select({ data: schema.contentBlocks.data })
      .from(schema.contentBlocks)
      .where(and(eq(schema.contentBlocks.key, SWARNABINDU_KEY), eq(schema.contentBlocks.isActive, true)))
      .limit(1);
    const data = row ? readSwarnabindu(row.data) : null;
    if (!data) return reply.code(404).send({ error: 'not found' });
    return { year: swarnabinduYear(data), ...data };
  });

  await app.register(swarnabinduAdminRoutes);
}

/** Same guards as the admin plugin (routes/admin.ts): a declared permission, staff sign-in with MFA, the role check. */
async function swarnabinduAdminRoutes(app: FastifyInstance) {
  app.addHook('onRoute', (route) => {
    const permission = (route.config as { permission?: unknown } | undefined)?.permission;
    if (!isPermission(permission)) {
      const methods = Array.isArray(route.method) ? route.method.join(',') : route.method;
      throw new Error(`admin route ${methods} ${route.url} must declare config.permission (lib/permissions.ts)`);
    }
  });
  app.addHook('preHandler', requireStaff);
  app.addHook('preHandler', requireRoutePermission);

  app.get('/v1/admin/swarnabindu', perm('content.read'), async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const [row] = await db
      .select()
      .from(schema.contentBlocks)
      .where(eq(schema.contentBlocks.key, SWARNABINDU_KEY))
      .limit(1);
    return { saved: row ? readSwarnabindu(row.data) : null, active: row?.isActive ?? false };
  });

  app.put('/v1/admin/swarnabindu', perm('content.publish'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const parsed = swarnabinduInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid', details: parsed.error.flatten() });
    const data = parsed.data;

    const [existing] = await db
      .select()
      .from(schema.contentBlocks)
      .where(eq(schema.contentBlocks.key, SWARNABINDU_KEY))
      .limit(1);
    // The poster must come from the admin's upload (checked and compressed), or be the one already saved. Both the page image and the JPEG copy (sent to enquirers) are checked.
    const before = existing ? readSwarnabindu(existing.data) : null;
    if (data.poster && foreignMediaUrls(posterMediaUrls(data.poster), posterMediaUrls(before?.poster)).length) {
      return reply.code(400).send(FOREIGN_MEDIA_ERROR);
    }

    if (existing) {
      await db
        .update(schema.contentBlocks)
        .set({ data, isActive: true })
        .where(eq(schema.contentBlocks.id, existing.id));
    } else {
      await db.insert(schema.contentBlocks).values({ key: SWARNABINDU_KEY, type: 'custom', data, isActive: true });
    }
    await auditAfter(req, {
      action: 'swarnabindu.update',
      entityType: 'content_block',
      entityId: existing?.id ?? null,
      changes: { before: before ? { dates: before.dates } : null, after: { dates: data.dates, poster: data.poster?.url ?? null } },
    });
    return { saved: data, active: true };
  });
}
