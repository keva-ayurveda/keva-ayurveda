import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, desc, eq, gte, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm, staffOf } from '../lib/admin-route';
import { auditAfter } from '../lib/audit';
import { requireRoutePermission, requireStaff } from '../lib/auth';
import { isFeatureEnabled } from '../lib/feature-flags';
import { isPermission } from '../lib/permissions';
import {
  CONSULTATION_SOURCE,
  CONSULTATION_STATUSES,
  DUPLICATE_WINDOW_MINUTES,
  adminListQuery,
  adminPatchInput,
  generateReference,
  isHoneypotFilled,
  parseConsultation,
  parseSearch,
  type ConsultationInput,
  type ConsultationStatus,
} from '../lib/consultations';

/**
 * Consultation requests from the website chat (Keva-owned; see CHATBOT.md). The shapes are
 * fixed by docs/plans/2026-12-06-chatbot.md.
 *
 * Public:
 *   POST  /v1/consultations             save one finished chat; 404 while `consultation_chat` is off
 * Admin (every role):
 *   GET   /v1/admin/consultations       list, newest first, with search and counts per status
 *   PATCH /v1/admin/consultations/:id   change the status or the staff note; audited
 *
 * A row holds a name, a phone number and an email address. None of them is ever logged, sent to
 * analytics or copied into the audit log: log lines and audit rows carry the row id only.
 */

const consultations = schema.consultations;
const profiles = schema.profiles;

const NO_DB = { error: 'database not configured' } as const;
const NOT_FOUND = { error: 'not found' } as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Postgres unique_violation, as thrown by postgres.js (directly or wrapped as `cause`). */
function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null ? (e as { code?: unknown }).code : undefined);
  return code(err) === '23505' || code((err as { cause?: unknown } | null)?.cause) === '23505';
}

const itemColumns = {
  id: consultations.id,
  reference: consultations.reference,
  enquiryType: consultations.enquiryType,
  branch: consultations.branch,
  preferredDate: consultations.preferredDate,
  name: consultations.name,
  phone: consultations.phone,
  email: consultations.email,
  source: consultations.source,
  pagePath: consultations.pagePath,
  status: consultations.status,
  staffNote: consultations.staffNote,
  handledBy: consultations.handledBy,
  handledByFullName: profiles.fullName,
  handledByEmail: profiles.email,
  handledAt: consultations.handledAt,
  createdAt: consultations.createdAt,
  updatedAt: consultations.updatedAt,
};

type ItemRow = {
  id: string;
  reference: string;
  enquiryType: string;
  branch: string;
  preferredDate: string;
  name: string;
  phone: string;
  email: string | null;
  source: string;
  pagePath: string | null;
  status: ConsultationStatus;
  staffNote: string | null;
  handledBy: string | null;
  handledByFullName: string | null;
  handledByEmail: string | null;
  handledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** The contract's item shape. */
function toItem(row: ItemRow) {
  const { handledByFullName, handledByEmail, ...rest } = row;
  return {
    ...rest,
    handledByName: row.handledBy ? handledByFullName?.trim() || handledByEmail || null : null,
    handledAt: row.handledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const selectItems = () =>
  db.select(itemColumns).from(consultations).leftJoin(profiles, eq(profiles.id, consultations.handledBy));

/** The WHERE clause for a search term, or undefined when there is none. */
function searchCondition(q: string | undefined): SQL | undefined {
  const search = parseSearch(q);
  if (!search) return undefined;
  if (search.kind === 'phone') return ilike(consultations.phone, search.pattern);
  return or(
    ilike(consultations.name, search.pattern),
    ilike(consultations.email, search.pattern),
    ilike(consultations.branch, search.pattern),
    ilike(consultations.reference, search.pattern),
  );
}

/**
 * Store one request and return its reference. A repeat of the same phone, type, branch and date
 * inside the duplicate window returns the first one's reference instead of a second row.
 *
 * One transaction per attempt: the advisory lock (held until commit) makes two identical
 * submissions arriving together run one after the other, so the second sees the first's row.
 * A reference that happens to be taken fails the unique index; the attempt is retried with a new one.
 */
async function saveConsultation(input: ConsultationInput, now: Date): Promise<string> {
  const since = new Date(now.getTime() - DUPLICATE_WINDOW_MINUTES * 60 * 1000);
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'consultation:' + input.phone}))`);
        const [existing] = await tx
          .select({ reference: consultations.reference })
          .from(consultations)
          .where(
            and(
              eq(consultations.phone, input.phone),
              eq(consultations.enquiryType, input.enquiryType),
              eq(consultations.branch, input.branch),
              eq(consultations.preferredDate, input.preferredDate),
              gte(consultations.createdAt, since),
            ),
          )
          .orderBy(desc(consultations.createdAt))
          .limit(1);
        if (existing) return existing.reference;

        const [row] = await tx
          .insert(consultations)
          .values({
            reference: generateReference(),
            enquiryType: input.enquiryType,
            branch: input.branch,
            preferredDate: input.preferredDate,
            name: input.name,
            phone: input.phone,
            email: input.email,
            source: CONSULTATION_SOURCE,
            pagePath: input.pagePath,
            consentAt: now,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ reference: consultations.reference });
        return row!.reference;
      });
    } catch (err) {
      if (isUniqueViolation(err) && attempt < 4) continue;
      throw err;
    }
  }
}

/** Same rule as the admin plugin: `:id` / `…Id` params are uuids, so a typo is a 400, not a 500. */
async function requireUuidParams(req: FastifyRequest, reply: FastifyReply) {
  const params = (req.params ?? {}) as Record<string, unknown>;
  for (const [name, value] of Object.entries(params)) {
    if (!/(^id|Id)$/.test(name)) continue;
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
      return reply.code(400).send({ error: 'invalid', field: name });
    }
  }
}

export async function consultationRoutes(app: FastifyInstance) {
  // ======================= Public =======================

  app.post(
    '/v1/consultations',
    {
      config: {
        // Unauthenticated and writes a row that staff then act on, so far tighter than the
        // global 100 a minute. A real visitor finishes one chat.
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (req, reply) => {
      if (!db) return reply.code(503).send(NO_DB);
      // Off means the feature is not there: the same answer as an unknown route.
      if (!(await isFeatureEnabled('consultation_chat'))) return reply.code(404).send(NOT_FOUND);

      // A script that filled the hidden field gets what looks like success and nothing is stored,
      // so it has no reason to try again differently.
      if (isHoneypotFilled(req.body)) return reply.code(201).send({ reference: generateReference() });

      const now = new Date();
      const parsed = parseConsultation(req.body, now);
      if (!parsed.ok) return reply.code(400).send({ error: 'invalid', fields: parsed.fields });

      const reference = await saveConsultation(parsed.data, now);
      return reply.code(201).send({ reference });
    },
  );

  // ======================= Admin =======================
  // Its own scope with the same guards the admin plugin (routes/admin.ts) puts on its routes, in
  // the same order: a route must declare a permission or the server refuses to start; then staff
  // sign-in (with MFA), the role check for that permission, and uuid path params.
  await app.register(consultationAdminRoutes);
}

export async function consultationAdminRoutes(app: FastifyInstance) {
  app.addHook('onRoute', (route) => {
    const permission = (route.config as { permission?: unknown } | undefined)?.permission;
    if (!isPermission(permission)) {
      const methods = Array.isArray(route.method) ? route.method.join(',') : route.method;
      throw new Error(`admin route ${methods} ${route.url} must declare config.permission (lib/permissions.ts)`);
    }
  });
  app.addHook('preHandler', requireStaff);
  app.addHook('preHandler', requireRoutePermission);
  app.addHook('preHandler', requireUuidParams);

  app.get('/v1/admin/consultations', perm('consultation.read'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const query = adminListQuery.safeParse(req.query ?? {});
    if (!query.success) {
      const fields = Object.fromEntries(query.error.issues.map((i) => [String(i.path[0] ?? 'query'), i.message]));
      return reply.code(400).send({ error: 'invalid', fields });
    }
    const { status, q, page, pageSize } = query.data;

    const matches = searchCondition(q);
    const where = status ? and(matches, eq(consultations.status, status)) : matches;

    const [rows, byStatus] = await Promise.all([
      selectItems()
        .where(where)
        .orderBy(desc(consultations.createdAt), desc(consultations.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      // Counts follow the search but not the status tab, so every tab shows its own number.
      db
        .select({ status: consultations.status, n: sql<number>`count(*)::int` })
        .from(consultations)
        .where(matches)
        .groupBy(consultations.status),
    ]);

    const counts = Object.fromEntries(CONSULTATION_STATUSES.map((s) => [s, 0])) as Record<ConsultationStatus, number>;
    for (const r of byStatus) counts[r.status] = r.n;
    const total = status ? counts[status] : CONSULTATION_STATUSES.reduce((n, s) => n + counts[s], 0);

    return { items: rows.map(toItem), total, page, pageSize, counts };
  });

  app.patch<{ Params: { id: string } }>(
    '/v1/admin/consultations/:id',
    perm('consultation.update'),
    async (req, reply) => {
      if (!db) return reply.code(503).send(NO_DB);
      const parsed = adminPatchInput.safeParse(req.body ?? {});
      if (!parsed.success) {
        const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? 'body'), i.message]));
        return reply.code(400).send({ error: 'invalid', fields });
      }
      const input = parsed.data;
      const { id } = req.params;

      const [existing] = await db
        .select({ status: consultations.status, staffNote: consultations.staffNote })
        .from(consultations)
        .where(eq(consultations.id, id))
        .limit(1);
      if (!existing) return reply.code(404).send(NOT_FOUND);

      const staffId = staffOf(req).userId;
      const now = new Date();
      await db
        .update(consultations)
        .set({
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.staffNote !== undefined ? { staffNote: input.staffNote } : {}),
          handledBy: UUID_RE.test(staffId) ? staffId : null,
          handledAt: now,
          updatedAt: now,
        })
        .where(eq(consultations.id, id));

      await auditAfter(req, {
        action: 'consultation.update',
        entityType: 'consultation',
        entityId: id,
        // The status change, and whether the note changed. Never the note's text or the
        // person's details: the audit log is read more widely than this list.
        changes: {
          fields: Object.keys(input),
          before: { status: existing.status },
          after: { status: input.status ?? existing.status },
          noteChanged: input.staffNote !== undefined && input.staffNote !== existing.staffNote,
        },
      });

      const [row] = await selectItems().where(eq(consultations.id, id)).limit(1);
      if (!row) return reply.code(404).send(NOT_FOUND);
      return toItem(row);
    },
  );
}
