import type { FastifyInstance } from 'fastify';
import { db, schema } from '@store/db';
import { FEATURE_FLAGS, FEATURE_FLAG_KEYS } from '@store/core';
import { perm } from '../lib/admin-route';

/**
 * Feature flags for the admin, read-only. Registered inside adminRoutes.
 *
 * GET /v1/admin/feature-flags   self.use   every declared flag with its state (every member: the
 *                                         sidebar needs them; the storefront reads them publicly too)
 *
 * The admin only reads flags (to show or hide pages such as Appointments). Nobody switches a flag
 * from the admin: the store's developer flips it in the `feature_flags` table (docs/feature-flags.md).
 */
export async function featureFlagAdminRoutes(app: FastifyInstance) {
  app.get('/v1/admin/feature-flags', perm('self.use'), async (_req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const rows = await db.select().from(schema.featureFlags);
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return FEATURE_FLAG_KEYS.map((key) => {
      const row = byKey.get(key);
      return {
        key,
        label: FEATURE_FLAGS[key].label,
        description: FEATURE_FLAGS[key].description,
        enabled: row ? row.enabled : FEATURE_FLAGS[key].defaultEnabled,
        updatedAt: row?.updatedAt ?? null,
      };
    });
  });
}
