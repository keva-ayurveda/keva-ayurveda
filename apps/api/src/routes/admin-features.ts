import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { FEATURE_FLAGS, FEATURE_FLAG_KEYS, isFeatureFlagKey } from '@store/core';
import { perm, staffOf } from '../lib/admin-route';
import { auditAfter } from '../lib/audit';
import { invalidateFeatureFlags } from '../lib/feature-flags';
import { invalidatePricingCache } from '../lib/pricing';

/**
 * Feature flags in the admin (Settings → Features). Registered inside adminRoutes.
 *
 * GET   /v1/admin/feature-flags        settings.read     every declared flag with its state
 * PATCH /v1/admin/feature-flags/:key   settings.payment  { enabled } — owner only, audited
 *
 * Owner only because a flag can switch on a payment method (COD) or another feature that moves
 * money or parcels, the same bar as Settings → Tax / COD / Shipping.
 */
export async function featureFlagAdminRoutes(app: FastifyInstance) {
  app.get('/v1/admin/feature-flags', perm('settings.read'), async (_req, reply) => {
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

  app.patch<{ Params: { key: string } }>(
    '/v1/admin/feature-flags/:key',
    perm('settings.payment'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const { key } = req.params;
      if (!isFeatureFlagKey(key)) return reply.code(404).send({ error: 'unknown_flag' });
      const body = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });

      const [existing] = await db
        .select({ enabled: schema.featureFlags.enabled })
        .from(schema.featureFlags)
        .where(eq(schema.featureFlags.key, key))
        .limit(1);
      const before = existing ? existing.enabled : FEATURE_FLAGS[key].defaultEnabled;
      const now = new Date();
      const updatedBy = staffOf(req).userId;
      await db
        .insert(schema.featureFlags)
        .values({ key, enabled: body.data.enabled, updatedAt: now, updatedBy })
        .onConflictDoUpdate({
          target: schema.featureFlags.key,
          set: { enabled: body.data.enabled, updatedAt: now, updatedBy },
        });
      invalidateFeatureFlags();
      // Store config (cart quotes, checkout) folds flags in, so its cache must go too.
      invalidatePricingCache();
      await auditAfter(req, {
        action: 'feature_flag.update',
        entityType: 'feature_flag',
        entityId: key,
        changes: { before: { enabled: before }, after: { enabled: body.data.enabled } },
      });
      return { key, enabled: body.data.enabled };
    },
  );
}
