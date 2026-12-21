import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import { franchiseListQuery, franchisePatchSchema, franchiseStatusesOf, parseFranchiseSearch } from '../lib/franchise';

/**
 * Admin → Franchise enquiries (client module, see FRANCHISE.md). Registered inside adminRoutes. Uses the
 * appointments permissions, so whoever handles enquiries handles these too.
 *
 * GET   /v1/admin/franchise-applications?status=&q=   appointment.read
 *       Newest first, at most 200. status takes a comma-separated list. q is one search box: digits search
 *       the phone, anything else name, email, city and state.
 * PATCH /v1/admin/franchise-applications/:id          appointment.manage — audited
 *       { status?, note? } → { application }
 */
export async function franchiseAdminRoutes(app: FastifyInstance) {
  app.get<{ Querystring: Record<string, string | undefined> }>(
    '/v1/admin/franchise-applications',
    perm('appointment.read'),
    async (req, reply) => {
      if (!db) return [];
      const q = franchiseListQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });
      const f = schema.franchiseApplications;
      const statuses = franchiseStatusesOf(q.data.status);
      const search = parseFranchiseSearch(q.data.q);
      const filters = [
        search?.kind === 'phone' ? ilike(f.phone, search.pattern) : undefined,
        search?.kind === 'text'
          ? or(ilike(f.name, search.pattern), ilike(f.email, search.pattern), ilike(f.city, search.pattern), ilike(f.state, search.pattern))
          : undefined,
        statuses.length ? inArray(f.status, statuses) : undefined,
      ].filter((x) => x !== undefined);
      return db
        .select()
        .from(f)
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(f.createdAt), asc(f.id))
        .limit(200);
    },
  );

  app.patch<{ Params: { id: string } }>(
    '/v1/admin/franchise-applications/:id',
    perm('appointment.manage'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      // A malformed id is simply not found (rather than a uuid cast error from Postgres).
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: 'not found' });
      const body = franchisePatchSchema.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
      const patch = body.data;
      const f = schema.franchiseApplications;

      const application = await db.transaction(async (tx) => {
        const [before] = await tx.select().from(f).where(eq(f.id, req.params.id)).for('update');
        if (!before) return null;
        const [after] = await tx
          .update(f)
          .set({
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.note !== undefined ? { note: patch.note || null } : {}),
            updatedAt: new Date(),
          })
          .where(eq(f.id, before.id))
          .returning();
        // The audit row records status and note only, never the applicant's details.
        await auditInTx(tx, req, {
          action: 'franchise_application.update',
          entityType: 'franchise_application',
          entityId: before.id,
          changes: { before: { status: before.status, note: before.note }, after: { status: after!.status, note: after!.note } },
        });
        return after!;
      });

      if (!application) return reply.code(404).send({ error: 'not found' });
      return { application };
    },
  );
}
