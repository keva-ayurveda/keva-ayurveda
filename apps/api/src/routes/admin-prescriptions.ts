import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, schema } from '@store/db';
import { perm, staffOf } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import { isFeatureEnabled } from '../lib/feature-flags';
import { supabaseAdmin } from '../lib/supabase';
import {
  PRESCRIPTION_BUCKET,
  PRESCRIPTION_SETTINGS_KEY,
  PRESCRIPTION_VIEW_SECONDS,
  addDays,
  istToday,
  loadPrescriptionSettings,
  parsePrescriptionSettings,
  prescriptionSettingsSchema,
} from '../lib/prescriptions';

const STATUSES = ['pending', 'approved', 'rejected'] as const;
type Status = (typeof STATUSES)[number];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (d: string) => DATE_RE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** Thrown inside a transaction to roll it back and answer with this status and body. */
class Refusal extends Error {
  constructor(
    readonly statusCode: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

const encodeCursor = (id: string) => Buffer.from(id, 'utf8').toString('base64url');
function decodeCursor(cursor: string | undefined): string | null {
  if (!cursor) return null;
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

/**
 * Prescriptions: review queue for rx_required products (COM-09, docs/store-operations.md §4).
 * Registered inside adminRoutes, so every route here must pass perm('<permission>').
 *
 * Health data: files are only reachable through 60-second signed URLs, each one audited before
 * it is issued (no audit row, no URL). Decisions are audited in the same transaction. Nothing
 * here logs a path or a status.
 */
export async function prescriptionAdminRoutes(app: FastifyInstance) {
  // After the admin plugin's own hooks (sign-in, permission), so the flag state is not shown to callers who
  // are not staff. Scoped to this plugin only.
  app.addHook('preHandler', async (_req, reply) => {
    if (!(await isFeatureEnabled('prescriptions'))) return reply.code(404).send({ error: 'not_found' });
  });

  const p = schema.prescriptions;
  const customer = alias(schema.profiles, 'rx_customer');
  const reviewer = alias(schema.profiles, 'rx_reviewer');

  // Queue. Pending is first-in first-out; decided lists show the newest first.
  app.get<{ Querystring: { status?: string; cursor?: string; limit?: string } }>(
    '/v1/admin/prescriptions',
    perm('prescription.read'),
    async (req, reply) => {
      const q = z
        .object({
          status: z.enum([...STATUSES, 'all']).default('pending'),
          cursor: z.string().max(100).optional(),
          limit: z.coerce.number().int().min(1).max(200).default(50),
        })
        .safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });
      const empty = { items: [], nextCursor: null, counts: { pending: 0, approved: 0, rejected: 0 } };
      if (!db) return empty;
      const { status, limit } = q.data;
      const cursorId = decodeCursor(q.data.cursor);
      if (q.data.cursor && !cursorId) return reply.code(400).send({ error: 'invalid', field: 'cursor' });

      const ascending = status === 'pending';
      const where: SQL[] = [];
      if (status !== 'all') where.push(eq(p.status, status));
      if (cursorId) {
        // Keyset on (created_at, id), read from the cursor row itself so no timestamp has to
        // survive a round trip through JavaScript's millisecond dates.
        const after = sql`(select ${p.createdAt}, ${p.id} from ${p} where ${p.id} = ${cursorId})`;
        where.push(ascending ? sql`(${p.createdAt}, ${p.id}) > ${after}` : sql`(${p.createdAt}, ${p.id}) < ${after}`);
      }

      const [rows, countRows] = await Promise.all([
        db
          .select({
            p,
            customerName: customer.fullName,
            customerEmail: customer.email,
            customerPhone: customer.phone,
            reviewerName: reviewer.fullName,
            reviewerEmail: reviewer.email,
            orderNumber: schema.orders.orderNumber,
            orderStatus: schema.orders.status,
            orderPaymentStatus: schema.orders.paymentStatus,
            orderFulfillmentStatus: schema.orders.fulfillmentStatus,
          })
          .from(p)
          .leftJoin(customer, eq(customer.id, p.userId))
          .leftJoin(reviewer, eq(reviewer.id, p.reviewedBy))
          .leftJoin(schema.orders, eq(schema.orders.id, p.orderId))
          .where(where.length ? and(...where) : undefined)
          .orderBy(ascending ? asc(p.createdAt) : desc(p.createdAt), ascending ? asc(p.id) : desc(p.id))
          .limit(limit + 1),
        db.select({ status: p.status, n: sql<number>`count(*)::int` }).from(p).groupBy(p.status),
      ]);

      const page = rows.slice(0, limit);
      const counts = { pending: 0, approved: 0, rejected: 0 };
      for (const c of countRows) counts[c.status as Status] = c.n;
      return {
        items: page.map((r) => ({
          id: r.p.id,
          status: r.p.status,
          mimeType: r.p.mimeType,
          sizeBytes: r.p.sizeBytes,
          createdAt: r.p.createdAt,
          reviewedAt: r.p.reviewedAt,
          reviewedBy: r.p.reviewedBy,
          reviewerName: r.reviewerName?.trim() || r.reviewerEmail || null,
          validUntil: r.p.validUntil,
          rejectionReason: r.p.rejectionReason,
          customer: {
            id: r.p.userId,
            name: r.customerName?.trim() || null,
            email: r.customerEmail,
            phone: r.customerPhone,
          },
          order: r.p.orderId
            ? {
                id: r.p.orderId,
                orderNumber: r.orderNumber,
                status: r.orderStatus,
                paymentStatus: r.orderPaymentStatus,
                fulfillmentStatus: r.orderFulfillmentStatus,
              }
            : null,
        })),
        nextCursor: rows.length > limit && page.length ? encodeCursor(page[page.length - 1]!.p.id) : null,
        counts,
      };
    },
  );

  // A 60-second link to the file. The audit row is written first, in the same transaction as
  // issuing the link: if the view cannot be recorded, no link is issued.
  app.get<{ Params: { id: string } }>(
    '/v1/admin/prescriptions/:id/file',
    perm('prescription.read'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      if (!supabaseAdmin) return reply.code(503).send({ error: 'storage_unavailable' });
      const storage = supabaseAdmin.storage.from(PRESCRIPTION_BUCKET);
      try {
        return await db.transaction(async (tx) => {
          const [row] = await tx
            .select({ id: p.id, storagePath: p.storagePath, mimeType: p.mimeType })
            .from(p)
            .where(eq(p.id, req.params.id))
            .limit(1);
          if (!row) throw new Refusal(404, { error: 'not found' });
          await auditInTx(tx, req, { action: 'prescription.view', entityType: 'prescription', entityId: row.id });
          const { data, error } = await storage.createSignedUrl(row.storagePath, PRESCRIPTION_VIEW_SECONDS);
          if (error || !data) throw new Refusal(502, { error: 'storage_unavailable' });
          return { url: data.signedUrl, expiresIn: PRESCRIPTION_VIEW_SECONDS, mimeType: row.mimeType };
        });
      } catch (err) {
        if (err instanceof Refusal) return reply.code(err.statusCode).send(err.body);
        throw err;
      }
    },
  );

  /**
   * Record a decision. A decision can be changed (a mistaken rejection approved, an approval
   * revoked); each change is audited with what it replaced. Revoking an approval holds any
   * unfulfilled order it is attached to.
   */
  async function decide(
    req: Parameters<typeof auditInTx>[1],
    id: string,
    next: { status: 'approved'; validUntil: string } | { status: 'rejected'; reason: string },
  ) {
    return db!.transaction(async (tx) => {
      const [before] = await tx.select().from(p).where(eq(p.id, id)).limit(1).for('update');
      if (!before) throw new Refusal(404, { error: 'not found' });
      if (before.status === next.status) throw new Refusal(409, { error: `already_${next.status}` });
      const [after] = await tx
        .update(p)
        .set({
          status: next.status,
          reviewedBy: staffOf(req).userId,
          reviewedAt: new Date(),
          validUntil: next.status === 'approved' ? next.validUntil : null,
          rejectionReason: next.status === 'rejected' ? next.reason : null,
        })
        .where(eq(p.id, id))
        .returning();
      await auditInTx(tx, req, {
        action: next.status === 'approved' ? 'prescription.approve' : 'prescription.reject',
        entityType: 'prescription',
        entityId: id,
        changes: {
          before: { status: before.status, validUntil: before.validUntil, rejectionReason: before.rejectionReason },
          after: { status: after!.status, validUntil: after!.validUntil, rejectionReason: after!.rejectionReason },
        },
      });
      return {
        id: after!.id,
        status: after!.status,
        validUntil: after!.validUntil,
        rejectionReason: after!.rejectionReason,
        reviewedAt: after!.reviewedAt,
        orderId: after!.orderId,
      };
    });
  }

  app.post<{ Params: { id: string } }>(
    '/v1/admin/prescriptions/:id/approve',
    perm('prescription.review'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const body = z.object({ validUntil: z.string().max(10).nullable().optional() }).safeParse(req.body ?? {});
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const today = istToday();
      let validUntil = body.data.validUntil;
      if (!validUntil) validUntil = addDays(today, (await loadPrescriptionSettings()).validityDays);
      // Not in the past, and no further out than the longest validity the settings allow.
      if (!isRealDate(validUntil) || validUntil < today || validUntil > addDays(today, 730)) {
        return reply.code(400).send({ error: 'invalid', field: 'validUntil' });
      }
      try {
        return await decide(req, req.params.id, { status: 'approved', validUntil });
      } catch (err) {
        if (err instanceof Refusal) return reply.code(err.statusCode).send(err.body);
        throw err;
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    '/v1/admin/prescriptions/:id/reject',
    perm('prescription.review'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      // Shown to the customer, so it says what to fix ("unreadable", "expired"), never anything clinical.
      const body = z.object({ reason: z.string().trim().min(1).max(200) }).safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', field: 'reason' });
      try {
        return await decide(req, req.params.id, { status: 'rejected', reason: body.data.reason });
      } catch (err) {
        if (err instanceof Refusal) return reply.code(err.statusCode).send(err.body);
        throw err;
      }
    },
  );

  app.get('/v1/admin/prescriptions/settings', perm('settings.read'), async () => loadPrescriptionSettings());

  // Owner only (settings.payment): the mode decides whether prescription-only items can be sold
  // without a reviewed prescription, a compliance decision like the tax settings.
  app.put('/v1/admin/prescriptions/settings', perm('settings.payment'), async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    const body = prescriptionSettingsSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    const value = body.data;
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ value: schema.settings.value })
        .from(schema.settings)
        .where(eq(schema.settings.key, PRESCRIPTION_SETTINGS_KEY))
        .limit(1);
      await tx
        .insert(schema.settings)
        .values({ key: PRESCRIPTION_SETTINGS_KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
      await auditInTx(tx, req, {
        action: 'settings.update',
        entityType: 'settings',
        entityId: PRESCRIPTION_SETTINGS_KEY,
        changes: { before: existing ? parsePrescriptionSettings(existing.value) : null, after: value },
      });
    });
    return value;
  });
}
