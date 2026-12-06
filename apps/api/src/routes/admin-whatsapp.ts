import { createHash } from 'node:crypto';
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
import {
  WHATSAPP_BOT_SETTINGS_KEY,
  clearWhatsappBotFlowCache,
  parseWhatsappBotFlow,
} from '../lib/whatsapp-bot/flow';
import {
  WHATSAPP_REMINDERS_KEY,
  loadWhatsappReminders,
  parseWhatsappReminders,
  whatsappRemindersSchema,
} from '../lib/appointments';

/** A flow is too big for an audit row; record its size and a fingerprint instead. */
function flowFingerprint(value: unknown): { nodes: number; sha256: string } | null {
  if (value === undefined || value === null) return null;
  const nodes = value && typeof value === 'object' ? (value as { nodes?: unknown }).nodes : undefined;
  return {
    nodes: nodes && typeof nodes === 'object' ? Object.keys(nodes).length : 0,
    sha256: createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16),
  };
}

/**
 * Settings → WhatsApp order updates: which order events message the customer automatically.
 * Registered inside adminRoutes.
 *
 * GET /v1/admin/whatsapp/order-events   settings.read     { events, all }
 * PUT /v1/admin/whatsapp/order-events   settings.manage   { events } — audited
 *
 * Settings → Appointment reminders (settings key whatsapp_reminders, jobs/appointment-reminders.ts):
 * GET /v1/admin/whatsapp/reminders       settings.read     { enabled, hoursBefore }
 * PUT /v1/admin/whatsapp/reminders       settings.manage   { enabled, hoursBefore } — audited
 *
 * The WhatsApp menu (settings key whatsapp_bot, lib/whatsapp-bot/flow.ts). No visual editor: the
 * store keeps the JSON in its own repo and loads it with apps/api/scripts/whatsapp-flow.ts or this PUT.
 * GET /v1/admin/whatsapp-bot/flow        settings.read     { flow, valid, error? }
 * PUT /v1/admin/whatsapp-bot/flow        settings.manage   body = the flow JSON — validated, audited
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

  app.get('/v1/admin/whatsapp/reminders', perm('settings.read'), async () => loadWhatsappReminders());

  app.put('/v1/admin/whatsapp/reminders', perm('settings.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = whatsappRemindersSchema.strict().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    const value = parseWhatsappReminders(body.data);
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, WHATSAPP_REMINDERS_KEY))
        .limit(1);
      await tx
        .insert(schema.settings)
        .values({ key: WHATSAPP_REMINDERS_KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
      await auditInTx(tx, req, {
        action: 'settings.update',
        entityType: 'settings',
        entityId: WHATSAPP_REMINDERS_KEY,
        changes: { before: existing ? parseWhatsappReminders(existing.value) : null, after: value },
      });
    });
    return value;
  });

  app.get('/v1/admin/whatsapp-bot/flow', perm('settings.read'), async () => {
    if (!db) return { flow: null, valid: false, error: 'database not configured' };
    const [row] = await db
      .select({ value: schema.settings.value })
      .from(schema.settings)
      .where(eq(schema.settings.key, WHATSAPP_BOT_SETTINGS_KEY))
      .limit(1);
    if (!row) return { flow: null, valid: false };
    const parsed = parseWhatsappBotFlow(row.value);
    return parsed.ok ? { flow: row.value, valid: true } : { flow: row.value, valid: false, error: parsed.error };
  });

  app.put('/v1/admin/whatsapp-bot/flow', perm('settings.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const parsed = parseWhatsappBotFlow(req.body);
    if (!parsed.ok) return reply.code(400).send({ error: 'invalid_flow', details: parsed.error });
    const value = parsed.flow;
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, WHATSAPP_BOT_SETTINGS_KEY))
        .limit(1);
      await tx
        .insert(schema.settings)
        .values({ key: WHATSAPP_BOT_SETTINGS_KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
      await auditInTx(tx, req, {
        action: 'settings.update',
        entityType: 'settings',
        entityId: WHATSAPP_BOT_SETTINGS_KEY,
        changes: { before: flowFingerprint(existing?.value), after: flowFingerprint(value) },
      });
    });
    // This instance reads the new menu at once; others within their 30 s cache.
    clearWhatsappBotFlowCache();
    return { flow: value, valid: true };
  });
}
