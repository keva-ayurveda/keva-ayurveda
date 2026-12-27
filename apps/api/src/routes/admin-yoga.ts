import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import { isFeatureEnabled } from '../lib/feature-flags';
import { parseAppointmentSearch } from '../lib/appointments';
import {
  canGoLive,
  cancelInput,
  changedPatientFields,
  courseCreateInput,
  coursePatchInput,
  paymentListQuery,
  resendInput,
  wouldBreakSelling,
} from '../lib/yoga-admin';
import { sendEnrolmentToAureva } from '../lib/yoga-aureva';
import { aurevaConfigured, removeAtAureva, type AurevaRemoveResult } from '../lib/aureva';

/**
 * Admin -> Yoga (Keva-owned; see YOGA.md). Registered inside adminRoutes, so it inherits staff
 * sign-in with MFA, the per-route permission check and uuid validation of `:id`. Every route also
 * answers 404 { error: 'not_found' } while the `yoga_courses` flag is off.
 *
 *   GET   /v1/admin/yoga/categories                           yoga.read
 *   GET   /v1/admin/yoga/courses                              yoga.read    with price, aurevaCourseId, paidCount
 *   GET   /v1/admin/yoga/courses/:id                          yoga.read
 *   POST  /v1/admin/yoga/courses                              yoga.manage  audited; `live` needs a price and an Aureva id (409 not_sellable)
 *   PATCH /v1/admin/yoga/courses/:id                          yoga.manage  audited; slug locked once live (409 slug_locked)
 *   DELETE /v1/admin/yoga/courses/:id                         yoga.manage  audited; refused once anyone has enrolled (409 has_enrolments)
 *   GET   /v1/admin/yoga/payments?q=&courseId=&status=&aureva=  yoga.read   newest first, with the Aureva outcome
 *   POST  /v1/admin/yoga/enrolments/:id/aureva/resend         yoga.manage  audited (field names only); sends to Aureva again
 *   POST  /v1/admin/yoga/enrolments/:id/cancel                yoga.manage  audited; no refund is made; asks Aureva to end access
 *   POST  /v1/admin/yoga/enrolments/:id/aureva/remove         yoga.manage  audited; asks Aureva again to end a cancelled enrolment's access
 *
 * Patient details are read here for staff and never written to a log or an audit row.
 */

const NO_DB = { error: 'database not configured' } as const;
const LIST_LIMIT = 200;

/** Thrown inside a transaction to roll it back and answer with this status and body. */
class Refusal extends Error {
  constructor(
    readonly statusCode: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

function refused(err: unknown, reply: FastifyReply) {
  if (err instanceof Refusal) return reply.code(err.statusCode).send(err.body);
  throw err;
}

function pgCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

type CourseRow = typeof schema.yogaCourses.$inferSelect;

/** The catalogue fields an audit row records. */
function courseAudit(c: CourseRow) {
  return {
    slug: c.slug,
    title: c.title,
    subtitle: c.subtitle,
    description: c.description,
    keywords: c.keywords,
    lengthDays: c.lengthDays,
    categoryId: c.categoryId,
    status: c.status,
    position: c.position,
    price: c.price,
    aurevaCourseId: c.aurevaCourseId,
  };
}

export async function yogaAdminRoutes(app: FastifyInstance) {
  // After the admin plugin's own hooks (sign-in, permission), so the flag state is not shown to
  // callers who are not staff. Scoped to this plugin only.
  app.addHook('preHandler', async (_req, reply) => {
    if (!(await isFeatureEnabled('yoga_courses'))) return reply.code(404).send({ error: 'not_found' });
  });

  const c = schema.yogaCourses;
  const en = schema.yogaEnrolments;
  const pay = schema.yogaPayments;

  // ---- Courses ----

  app.get('/v1/admin/yoga/categories', perm('yoga.read'), async (_req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const cat = schema.yogaCategories;
    const categories = await db
      .select({ id: cat.id, slug: cat.slug, name: cat.name, position: cat.position })
      .from(cat)
      .orderBy(asc(cat.position), asc(cat.name));
    return { categories };
  });

  /** Enrolments of a course that have been paid for and not cancelled. */
  const paidCountOf = (courseId: SQL | typeof c.id) =>
    sql<number>`(select count(*)::int from ${en} where ${en.courseId} = ${courseId} and ${en.status} = 'active')`;

  app.get('/v1/admin/yoga/courses', perm('yoga.read'), async (_req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const rows = await db
      .select({ course: c, categoryName: schema.yogaCategories.name, paidCount: paidCountOf(c.id) })
      .from(c)
      .innerJoin(schema.yogaCategories, eq(schema.yogaCategories.id, c.categoryId))
      .orderBy(asc(schema.yogaCategories.position), asc(c.position), asc(c.title))
      .limit(LIST_LIMIT);
    return rows.map((r) => ({ ...r.course, categoryName: r.categoryName, paidCount: r.paidCount }));
  });

  async function courseDetail(id: string) {
    const [course] = await db!.select().from(c).where(eq(c.id, id)).limit(1);
    if (!course) return null;
    const [category] = await db!
      .select({ id: schema.yogaCategories.id, slug: schema.yogaCategories.slug, name: schema.yogaCategories.name })
      .from(schema.yogaCategories)
      .where(eq(schema.yogaCategories.id, course.categoryId))
      .limit(1);
    const [paid] = await db!.select({ n: paidCountOf(c.id) }).from(c).where(eq(c.id, id)).limit(1);
    return { ...course, category: category ?? null, paidCount: paid?.n ?? 0 };
  }

  app.get<{ Params: { id: string } }>('/v1/admin/yoga/courses/:id', perm('yoga.read'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const detail = await courseDetail(req.params.id);
    if (!detail) return reply.code(404).send({ error: 'not found' });
    return detail;
  });

  async function categoryExists(id: string): Promise<boolean> {
    const [row] = await db!
      .select({ id: schema.yogaCategories.id })
      .from(schema.yogaCategories)
      .where(eq(schema.yogaCategories.id, id))
      .limit(1);
    return !!row;
  }

  app.post('/v1/admin/yoga/courses', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const body = courseCreateInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    if (!(await categoryExists(body.data.categoryId))) return reply.code(400).send({ error: 'unknown_category' });
    const sellable = { price: body.data.price ?? null, aurevaCourseId: body.data.aurevaCourseId ?? null };
    if (body.data.status === 'live' && !canGoLive(sellable)) return reply.code(409).send({ error: 'not_sellable' });
    try {
      const created = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(c)
          .values({
            slug: body.data.slug,
            title: body.data.title,
            subtitle: body.data.subtitle ?? null,
            description: body.data.description ?? null,
            keywords: body.data.keywords ?? null,
            lengthDays: body.data.lengthDays ?? null,
            categoryId: body.data.categoryId,
            status: body.data.status,
            position: body.data.position,
            ...sellable,
          })
          .returning();
        await auditInTx(tx, req, {
          action: 'yoga.course_create',
          entityType: 'yoga_course',
          entityId: row!.id,
          changes: { after: courseAudit(row!) },
        });
        return row!;
      });
      return reply.code(201).send(created);
    } catch (err) {
      if (pgCode(err) === '23505') return reply.code(409).send({ error: 'slug_taken' });
      throw err;
    }
  });

  app.patch<{ Params: { id: string } }>('/v1/admin/yoga/courses/:id', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const body = coursePatchInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    if (body.data.categoryId && !(await categoryExists(body.data.categoryId))) {
      return reply.code(400).send({ error: 'unknown_category' });
    }
    try {
      return await db.transaction(async (tx) => {
        const [before] = await tx.select().from(c).where(eq(c.id, req.params.id)).limit(1).for('no key update');
        if (!before) throw new Refusal(404, { error: 'not found' });
        if (body.data.slug !== undefined && body.data.slug !== before.slug && before.status === 'live') {
          throw new Refusal(409, { error: 'slug_locked' });
        }
        if (wouldBreakSelling(before, body.data)) throw new Refusal(409, { error: 'not_sellable' });
        const [after] = await tx
          .update(c)
          .set({ ...body.data, updatedAt: new Date() })
          .where(eq(c.id, req.params.id))
          .returning();
        await auditInTx(tx, req, {
          action: 'yoga.course_update',
          entityType: 'yoga_course',
          entityId: before.id,
          changes: { before: courseAudit(before), after: courseAudit(after!) },
        });
        return after!;
      });
    } catch (err) {
      if (pgCode(err) === '23505') return reply.code(409).send({ error: 'slug_taken' });
      return refused(err, reply);
    }
  });

  /**
   * Removes a course nobody has enrolled in. A course with any enrolment (paid, pending or cancelled) keeps its
   * payment history, so it answers 409 has_enrolments; staff set it to Hidden instead.
   */
  app.delete<{ Params: { id: string } }>('/v1/admin/yoga/courses/:id', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    try {
      await db.transaction(async (tx) => {
        const [before] = await tx.select().from(c).where(eq(c.id, req.params.id)).limit(1).for('update');
        if (!before) throw new Refusal(404, { error: 'not found' });
        const [used] = await tx.select({ id: en.id }).from(en).where(eq(en.courseId, before.id)).limit(1);
        if (used) throw new Refusal(409, { error: 'has_enrolments' });
        await tx.delete(c).where(eq(c.id, before.id));
        await auditInTx(tx, req, {
          action: 'yoga.course_delete',
          entityType: 'yoga_course',
          entityId: before.id,
          changes: { before: courseAudit(before) },
        });
      });
      return reply.code(204).send();
    } catch (err) {
      // An enrolment made between the check and the delete: the foreign key refuses it.
      if (pgCode(err) === '23503') return reply.code(409).send({ error: 'has_enrolments' });
      return refused(err, reply);
    }
  });

  // ---- Payments and the Aureva hand-off ----

  /** Name, email or phone search over the details given at enrolment (phone compared on digits only). */
  function patientSearch(q: string | undefined): SQL | undefined {
    const search = parseAppointmentSearch(q);
    if (!search) return undefined;
    return search.kind === 'phone'
      ? sql`regexp_replace(coalesce(${en.patientPhone}, ''), '[^0-9]', '', 'g') like ${search.pattern}`
      : or(ilike(en.patientName, search.pattern), ilike(en.patientEmail, search.pattern));
  }

  app.get<{ Querystring: Record<string, string | undefined> }>('/v1/admin/yoga/payments', perm('yoga.read'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const q = paymentListQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'invalid' });
    const where = [
      patientSearch(q.data.q),
      q.data.courseId ? eq(en.courseId, q.data.courseId) : undefined,
      q.data.status ? eq(pay.status, q.data.status) : undefined,
      q.data.aureva ? eq(en.aurevaStatus, q.data.aureva) : undefined,
    ].filter((f): f is SQL => f !== undefined);
    const rows = await db
      .select({
        paymentId: pay.id,
        enrolmentId: en.id,
        paidAt: pay.capturedAt,
        months: pay.months,
        aurevaSentAt: pay.aurevaSentAt,
        endsAt: en.endsAt,
        aurevaEmailSent: en.aurevaEmailSent,
        aurevaRemoval: en.aurevaRemoval,
        createdAt: pay.createdAt,
        amount: pay.amount,
        currency: pay.currency,
        paymentStatus: pay.status,
        providerPaymentId: pay.providerPaymentId,
        providerOrderId: pay.providerOrderId,
        courseTitle: c.title,
        courseSlug: c.slug,
        patientName: en.patientName,
        patientEmail: en.patientEmail,
        patientPhone: en.patientPhone,
        enrolmentStatus: en.status,
        aurevaStatus: en.aurevaStatus,
        aurevaCourseStatus: en.aurevaCourseStatus,
        aurevaError: en.aurevaError,
        aurevaAttempts: en.aurevaAttempts,
        aurevaLastAttemptAt: en.aurevaLastAttemptAt,
      })
      .from(pay)
      .innerJoin(en, eq(en.id, pay.enrolmentId))
      .innerJoin(c, eq(c.id, en.courseId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(pay.createdAt), asc(pay.id))
      .limit(LIST_LIMIT);
    return rows;
  });

  /** The enrolment as staff see it after an action: status, patient details and the Aureva outcome. */
  const enrolmentView = (e: typeof en.$inferSelect) => ({
    id: e.id,
    status: e.status,
    endedReason: e.endedReason,
    patientName: e.patientName,
    patientEmail: e.patientEmail,
    patientPhone: e.patientPhone,
    aurevaStatus: e.aurevaStatus,
    aurevaCourseStatus: e.aurevaCourseStatus,
    aurevaError: e.aurevaError,
    aurevaAttempts: e.aurevaAttempts,
    aurevaLastAttemptAt: e.aurevaLastAttemptAt,
    endsAt: e.endsAt,
    aurevaEmailSent: e.aurevaEmailSent,
    aurevaRemoval: e.aurevaRemoval,
  });

  /** The word stored for a removal outcome; a failure keeps its short reason, never the key. */
  const removalWord = (r: AurevaRemoveResult): string => (r.kind === 'failed' ? `failed:${r.reason}` : r.kind);

  /**
   * Asks Aureva to end a cancelled enrolment's access and stores the outcome. An enrolment Aureva never accepted has
   * nothing to remove (`not_sent`). Never throws: the cancel itself is already saved.
   */
  async function removeAccess(id: string) {
    const [row] = await db!
      .select({ email: en.patientEmail, aurevaStatus: en.aurevaStatus, aurevaCourseId: c.aurevaCourseId })
      .from(en)
      .innerJoin(c, eq(c.id, en.courseId))
      .where(eq(en.id, id))
      .limit(1);
    let word: string;
    if (!row || !['enrolled', 'already_enrolled'].includes(row.aurevaStatus)) word = 'not_sent';
    else if (!row.email || !row.aurevaCourseId) word = 'failed:no_details';
    else word = removalWord(await removeAtAureva({ email: row.email, courseId: row.aurevaCourseId }));
    const [after] = await db!.update(en).set({ aurevaRemoval: word, updatedAt: new Date() }).where(eq(en.id, id)).returning();
    return after!;
  }

  /**
   * Corrects the patient's details if given, then sends to Aureva again and waits for the answer. The
   * audit row names the fields that changed, never their values. A send refused because another attempt ran in
   * the last 30 seconds answers 409 busy (the corrections are already saved). Without Aureva's address and key it
   * answers 503 yoga_delivery_unavailable and changes nothing.
   */
  app.post<{ Params: { id: string } }>('/v1/admin/yoga/enrolments/:id/aureva/resend', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    // Without Aureva's address and key the send would be skipped; say so before saving anything.
    if (!aurevaConfigured) return reply.code(503).send({ error: 'yoga_delivery_unavailable' });
    const body = resendInput.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      await db.transaction(async (tx) => {
        const [before] = await tx.select().from(en).where(eq(en.id, req.params.id)).limit(1).for('update');
        if (!before) throw new Refusal(404, { error: 'not found' });
        if (before.status !== 'active') throw new Refusal(409, { error: 'not_active' });
        const changed = changedPatientFields(before, body.data);
        const patch = {
          ...(changed.includes('name') ? { patientName: body.data.name } : {}),
          ...(changed.includes('email') ? { patientEmail: body.data.email } : {}),
          ...(changed.includes('phone') ? { patientPhone: body.data.phone } : {}),
        };
        if (changed.length) await tx.update(en).set({ ...patch, updatedAt: new Date() }).where(eq(en.id, before.id));
        await auditInTx(tx, req, {
          action: 'yoga.enrolment.aureva_resend',
          entityType: 'yoga_enrolment',
          entityId: before.id,
          changes: { fieldsChanged: changed },
        });
      });
    } catch (err) {
      return refused(err, reply);
    }
    const sent = await sendEnrolmentToAureva(req.params.id, { manual: true, log: req.log });
    if (sent === 'skipped') return reply.code(409).send({ error: 'busy' });
    const [fresh] = await db.select().from(en).where(eq(en.id, req.params.id)).limit(1);
    return enrolmentView(fresh!);
  });

  /**
   * Marks a paid enrolment cancelled (for example after a refund made in Razorpay) and asks Aureva to end the
   * patient's access at once. Moves no money. The answer carries `aurevaRemoval`, so staff see whether Aureva did it.
   */
  app.post<{ Params: { id: string } }>('/v1/admin/yoga/enrolments/:id/cancel', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const body = cancelInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      await db.transaction(async (tx) => {
        const [before] = await tx.select().from(en).where(eq(en.id, req.params.id)).limit(1).for('update');
        if (!before) throw new Refusal(404, { error: 'not found' });
        if (before.status !== 'active') throw new Refusal(409, { error: 'not_active' });
        const [after] = await tx
          .update(en)
          // aurevaNextAttemptAt null: the retry job leaves the row alone.
          .set({ status: 'cancelled', endedReason: body.data.reason, aurevaNextAttemptAt: null, updatedAt: new Date() })
          .where(eq(en.id, before.id))
          .returning();
        await auditInTx(tx, req, {
          action: 'yoga.enrolment.cancel',
          entityType: 'yoga_enrolment',
          entityId: before.id,
          reason: body.data.reason,
          changes: { before: { status: before.status }, after: { status: after!.status } },
        });
      });
    } catch (err) {
      return refused(err, reply);
    }
    return enrolmentView(await removeAccess(req.params.id));
  });

  /** Asks Aureva again to end a cancelled enrolment's access (after a failed attempt). */
  app.post<{ Params: { id: string } }>('/v1/admin/yoga/enrolments/:id/aureva/remove', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    if (!aurevaConfigured) return reply.code(503).send({ error: 'yoga_delivery_unavailable' });
    try {
      await db.transaction(async (tx) => {
        const [before] = await tx.select().from(en).where(eq(en.id, req.params.id)).limit(1).for('update');
        if (!before) throw new Refusal(404, { error: 'not found' });
        if (before.status !== 'cancelled') throw new Refusal(409, { error: 'not_cancelled' });
        await auditInTx(tx, req, { action: 'yoga.enrolment.aureva_remove', entityType: 'yoga_enrolment', entityId: before.id });
      });
    } catch (err) {
      return refused(err, reply);
    }
    return enrolmentView(await removeAccess(req.params.id));
  });
}
