import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import { isFeatureEnabled } from '../lib/feature-flags';
import { CONSULTATION_SETTINGS_KEY, parseConsultationFees, parseFeesBody } from '../lib/consultation';
import { loadConsultationFees } from '../lib/consultation-payments';

/**
 * Settings → Consultation fees (settings key `consultation`, integer paise). Registered inside adminRoutes.
 *
 * GET /v1/admin/consultation/fees   settings.read     { clinicFee, onlineFee, paymentsEnabled }
 * PUT /v1/admin/consultation/fees   settings.manage   { clinicFee, onlineFee } — validated, audited
 *
 * `paymentsEnabled` is the `consultation_payments` flag; only the developer flips it, so the admin
 * only shows whether online payment is on.
 */
export async function consultationAdminRoutes(app: FastifyInstance) {
  app.get('/v1/admin/consultation/fees', perm('settings.read'), async () => {
    const fees = await loadConsultationFees();
    return {
      clinicFee: fees?.clinicFee ?? null,
      onlineFee: fees?.onlineFee ?? null,
      paymentsEnabled: await isFeatureEnabled('consultation_payments'),
    };
  });

  app.put('/v1/admin/consultation/fees', perm('settings.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const value = parseFeesBody(req.body);
    if (!value) return reply.code(400).send({ error: 'invalid' });
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, CONSULTATION_SETTINGS_KEY))
        .limit(1);
      await tx
        .insert(schema.settings)
        .values({ key: CONSULTATION_SETTINGS_KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
      await auditInTx(tx, req, {
        action: 'settings.update',
        entityType: 'settings',
        entityId: CONSULTATION_SETTINGS_KEY,
        changes: { before: existing ? parseConsultationFees(existing.value) : null, after: value },
      });
    });
    return {
      ...value,
      paymentsEnabled: await isFeatureEnabled('consultation_payments'),
    };
  });
}
