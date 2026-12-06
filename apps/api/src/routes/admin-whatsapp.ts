import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import {
  ORDER_NOTIFICATIONS,
  WHATSAPP_ORDER_EVENTS_KEY,
  loadWhatsAppOrderEvents,
  parseWhatsAppOrderEvents,
  whatsappOrderEventsSchema,
} from '../lib/notifications';

/**
 * Settings → WhatsApp order updates: which order events message the customer automatically.
 * Registered inside adminRoutes.
 *
 * GET /v1/admin/whatsapp/order-events   settings.read     { events, all }
 * PUT /v1/admin/whatsapp/order-events   settings.manage   { events } — audited
 */
export async function whatsappAdminRoutes(app: FastifyInstance) {
  app.get('/v1/admin/whatsapp/order-events', perm('settings.read'), async () => ({
    events: await loadWhatsAppOrderEvents(),
    all: ORDER_NOTIFICATIONS,
  }));

  app.put('/v1/admin/whatsapp/order-events', perm('settings.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = z.object({ events: whatsappOrderEventsSchema }).strict().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    const value = parseWhatsAppOrderEvents(body.data.events);
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, WHATSAPP_ORDER_EVENTS_KEY))
        .limit(1);
      await tx
        .insert(schema.settings)
        .values({ key: WHATSAPP_ORDER_EVENTS_KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
      await auditInTx(tx, req, {
        action: 'settings.update',
        entityType: 'settings',
        entityId: WHATSAPP_ORDER_EVENTS_KEY,
        changes: { before: existing ? parseWhatsAppOrderEvents(existing.value) : null, after: value },
      });
    });
    return { events: value, all: ORDER_NOTIFICATIONS };
  });
}
