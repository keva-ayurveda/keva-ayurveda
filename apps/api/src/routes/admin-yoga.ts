import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, asc, desc, eq, ilike, inArray, notInArray, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import { isFeatureEnabled } from '../lib/feature-flags';
import { parseAppointmentSearch } from '../lib/appointments';
import { accessWindow, enrolmentUsable } from '../lib/yoga';
import {
  accessInput,
  canEndAccess,
  courseCreateInput,
  coursePatchInput,
  enrolmentListQuery,
  grantBase,
  groupActivePrices,
  lessonsPutInput,
  pricesPutInput,
  runListQuery,
} from '../lib/yoga-admin';

/**
 * Admin → Yoga (Keva-owned; see YOGA.md). Registered inside adminRoutes, so it inherits staff
 * sign-in with MFA, the per-route permission check and uuid validation of `:id`. Every route also
 * answers 404 { error: 'not_found' } while the `yoga_courses` flag is off.
 *
 *   GET  /v1/admin/yoga/courses                        yoga.read
 *   GET  /v1/admin/yoga/courses/:id                    yoga.read    course + category + lessons (video fields) + all price options
 *   POST /v1/admin/yoga/courses                        yoga.manage  audited
 *   PATCH /v1/admin/yoga/courses/:id                   yoga.manage  audited; slug locked once live (409 slug_locked)
 *   PUT  /v1/admin/yoga/courses/:id/lessons            yoga.manage  audited; upsert by day, drops days not in the body
 *   PUT  /v1/admin/yoga/courses/:id/prices             yoga.manage  audited; missing options become inactive, never deleted
 *   GET  /v1/admin/yoga/enrolments?q=&courseId=&status=  yoga.read
 *   POST /v1/admin/yoga/enrolments/:id/access          yoga.manage  audited; no payment or refund is made
 *   GET  /v1/admin/yoga/challenge/runs?q=              yoga.read    no tracker values, no quiz answers
 *   GET  /v1/admin/yoga/challenge/runs/:id/checkins    yoga.health  the only response with health data; audited on every view
 *
 * Health data (tracker values, quiz answers, diet notes) is never logged and never written to an
 * audit row: the audit row for a view records who looked at which run.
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
  };
}

const lessonAudit = (l: typeof schema.yogaLessons.$inferSelect) => ({
  dayNumber: l.dayNumber,
  title: l.title,
  videoProvider: l.videoProvider,
  videoRef: l.videoRef,
  status: l.status,
});

const optionAudit = (o: typeof schema.yogaPriceOptions.$inferSelect) => ({
  id: o.id,
  label: o.label,
  amount: o.amount,
  accessDays: o.accessDays,
  isActive: o.isActive,
  position: o.position,
});

/** Name, email and phone search over profiles, the way the appointments box works. */
function profileSearch(q: string | undefined) {
  const search = parseAppointmentSearch(q);
  const p = schema.profiles;
  if (!search) return undefined;
  return search.kind === 'phone'
    ? ilike(p.phone, search.pattern)
    : or(ilike(p.fullName, search.pattern), ilike(p.email, search.pattern));
}

const customerOf = (r: { id: string | null; name: string | null; email: string | null; phone: string | null }) => ({
  id: r.id,
  name: r.name?.trim() || null,
  email: r.email,
  phone: r.phone,
});

export async function yogaAdminRoutes(app: FastifyInstance) {
  // After the admin plugin's own hooks (sign-in, permission), so the flag state is not shown to
  // callers who are not staff. Scoped to this plugin only.
  app.addHook('preHandler', async (_req, reply) => {
    if (!(await isFeatureEnabled('yoga_courses'))) return reply.code(404).send({ error: 'not_found' });
  });

  const c = schema.yogaCourses;
  const l = schema.yogaLessons;
  const po = schema.yogaPriceOptions;
  const en = schema.yogaEnrolments;
  const pr = schema.profiles;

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

  app.get('/v1/admin/yoga/courses', perm('yoga.read'), async (_req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const rows = await db
      .select({
        course: c,
        categoryName: schema.yogaCategories.name,
        lessonCount: sql<number>`(select count(*)::int from ${l} where ${l.courseId} = ${c.id})`,
        readyLessonCount: sql<number>`(select count(*)::int from ${l} where ${l.courseId} = ${c.id} and ${l.status} = 'ready')`,
        activePriceCount: sql<number>`(select count(*)::int from ${po} where ${po.courseId} = ${c.id} and ${po.isActive})`,
      })
      .from(c)
      .innerJoin(schema.yogaCategories, eq(schema.yogaCategories.id, c.categoryId))
      .orderBy(asc(schema.yogaCategories.position), asc(c.position), asc(c.title))
      .limit(LIST_LIMIT);
    // One extra query for every course's active options, grouped here (no per-course query).
    const prices = rows.length
      ? groupActivePrices(
          await db
            .select({ courseId: po.courseId, label: po.label, amount: po.amount, accessDays: po.accessDays, isActive: po.isActive })
            .from(po)
            .where(and(eq(po.isActive, true), inArray(po.courseId, rows.map((r) => r.course.id))))
            .orderBy(asc(po.position), asc(po.createdAt)),
        )
      : new Map();
    return rows.map((r) => ({
      ...r.course,
      prices: prices.get(r.course.id) ?? [],
      categoryName: r.categoryName,
      lessonCount: r.lessonCount,
      readyLessonCount: r.readyLessonCount,
      activePriceCount: r.activePriceCount,
    }));
  });

  async function courseDetail(id: string) {
    const [course] = await db!.select().from(c).where(eq(c.id, id)).limit(1);
    if (!course) return null;
    const [category] = await db!
      .select({ id: schema.yogaCategories.id, slug: schema.yogaCategories.slug, name: schema.yogaCategories.name })
      .from(schema.yogaCategories)
      .where(eq(schema.yogaCategories.id, course.categoryId))
      .limit(1);
    const lessons = await db!.select().from(l).where(eq(l.courseId, id)).orderBy(asc(l.dayNumber));
    const priceOptions = await db!.select().from(po).where(eq(po.courseId, id)).orderBy(asc(po.position), asc(po.createdAt));
    return { ...course, category: category ?? null, lessons, priceOptions };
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
   * Replaces the lesson list in one transaction. Upsert by (course, day), then delete only the
   * days missing from the body, so a lesson's row (and id) survives an edit. Customer progress is
   * keyed by (enrolment, day number) with no reference to lessons, so deleting a lesson row never
   * touches what a customer owns.
   */
  app.put<{ Params: { id: string } }>('/v1/admin/yoga/courses/:id/lessons', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const body = lessonsPutInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      return await db.transaction(async (tx) => {
        const [course] = await tx.select({ id: c.id }).from(c).where(eq(c.id, req.params.id)).limit(1).for('no key update');
        if (!course) throw new Refusal(404, { error: 'not found' });
        const before = await tx.select().from(l).where(eq(l.courseId, course.id)).orderBy(asc(l.dayNumber));
        const days = body.data.lessons.map((x) => x.dayNumber);
        if (days.length) {
          await tx
            .insert(l)
            .values(
              body.data.lessons.map((x) => ({
                courseId: course.id,
                dayNumber: x.dayNumber,
                title: x.title ?? null,
                videoProvider: x.videoProvider ?? null,
                videoRef: x.videoRef ?? null,
                status: x.status,
              })),
            )
            .onConflictDoUpdate({
              target: [l.courseId, l.dayNumber],
              set: {
                title: sql`excluded.title`,
                videoProvider: sql`excluded.video_provider`,
                videoRef: sql`excluded.video_ref`,
                status: sql`excluded.status`,
                updatedAt: new Date(),
              },
            });
        }
        await tx.delete(l).where(and(eq(l.courseId, course.id), days.length ? notInArray(l.dayNumber, days) : undefined));
        const after = await tx.select().from(l).where(eq(l.courseId, course.id)).orderBy(asc(l.dayNumber));
        await auditInTx(tx, req, {
          action: 'yoga.lessons_replace',
          entityType: 'yoga_course',
          entityId: course.id,
          changes: { before: before.map(lessonAudit), after: after.map(lessonAudit) },
        });
        return { lessons: after };
      });
    } catch (err) {
      return refused(err, reply);
    }
  });

  /** Options with an id are updated, without are inserted, missing become inactive (never deleted). */
  app.put<{ Params: { id: string } }>('/v1/admin/yoga/courses/:id/prices', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const body = pricesPutInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      return await db.transaction(async (tx) => {
        const [course] = await tx.select({ id: c.id }).from(c).where(eq(c.id, req.params.id)).limit(1).for('no key update');
        if (!course) throw new Refusal(404, { error: 'not found' });
        const before = await tx.select().from(po).where(eq(po.courseId, course.id));
        const own = new Set(before.map((o) => o.id));
        for (const o of body.data.options) {
          if (o.id && !own.has(o.id)) throw new Refusal(400, { error: 'option_not_in_course', id: o.id });
        }
        const kept = new Set<string>();
        for (const [position, o] of body.data.options.entries()) {
          const values = { label: o.label, amount: o.amount, accessDays: o.accessDays, isActive: o.isActive, position };
          if (o.id) {
            kept.add(o.id);
            await tx.update(po).set({ ...values, updatedAt: new Date() }).where(and(eq(po.id, o.id), eq(po.courseId, course.id)));
          } else {
            const [row] = await tx.insert(po).values({ courseId: course.id, ...values }).returning({ id: po.id });
            kept.add(row!.id);
          }
        }
        const dropped = before.filter((o) => !kept.has(o.id) && o.isActive).map((o) => o.id);
        if (dropped.length) {
          await tx.update(po).set({ isActive: false, updatedAt: new Date() }).where(inArray(po.id, dropped));
        }
        const after = await tx.select().from(po).where(eq(po.courseId, course.id)).orderBy(asc(po.position), asc(po.createdAt));
        await auditInTx(tx, req, {
          action: 'yoga.prices_replace',
          entityType: 'yoga_course',
          entityId: course.id,
          changes: { before: before.map(optionAudit), after: after.map(optionAudit) },
        });
        return { options: after };
      });
    } catch (err) {
      return refused(err, reply);
    }
  });

  // ---- Enrolments ----

  app.get<{ Querystring: Record<string, string | undefined> }>(
    '/v1/admin/yoga/enrolments',
    perm('yoga.read'),
    async (req, reply) => {
      if (!db) return reply.code(503).send(NO_DB);
      const q = enrolmentListQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });
      const where = [
        profileSearch(q.data.q),
        q.data.courseId ? eq(en.courseId, q.data.courseId) : undefined,
        q.data.status ? eq(en.status, q.data.status) : undefined,
      ].filter((f) => f !== undefined);
      const rows = await db
        .select({
          id: en.id,
          courseId: en.courseId,
          courseTitle: c.title,
          lengthDays: c.lengthDays,
          status: en.status,
          startsAt: en.startsAt,
          endsAt: en.endsAt,
          endedReason: en.endedReason,
          createdAt: en.createdAt,
          customerId: pr.id,
          customerName: pr.fullName,
          customerEmail: pr.email,
          customerPhone: pr.phone,
          completedDays: sql<number>`(select count(*)::int from ${schema.yogaLessonProgress} where ${schema.yogaLessonProgress.enrolmentId} = ${en.id})`,
        })
        .from(en)
        .innerJoin(c, eq(c.id, en.courseId))
        .leftJoin(pr, eq(pr.id, en.customerId))
        .where(where.length ? and(...where) : undefined)
        .orderBy(desc(en.updatedAt), asc(en.id))
        .limit(LIST_LIMIT);
      const now = new Date();
      return rows.map((r) => ({
        id: r.id,
        courseId: r.courseId,
        courseTitle: r.courseTitle,
        status: r.status,
        usable: enrolmentUsable(r, now),
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        endedReason: r.endedReason,
        completedDays: r.completedDays,
        lengthDays: r.lengthDays,
        createdAt: r.createdAt,
        customer: customerOf({ id: r.customerId, name: r.customerName, email: r.customerEmail, phone: r.customerPhone }),
      }));
    },
  );

  app.post<{ Params: { id: string } }>('/v1/admin/yoga/enrolments/:id/access', perm('yoga.manage'), async (req, reply) => {
    if (!db) return reply.code(503).send(NO_DB);
    const body = accessInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
    try {
      return await db.transaction(async (tx) => {
        const [before] = await tx.select().from(en).where(eq(en.id, req.params.id)).limit(1).for('update');
        if (!before) throw new Refusal(404, { error: 'not found' });
        if (body.data.action === 'end' && !canEndAccess(before)) throw new Refusal(409, { error: 'not_started' });
        const now = new Date();
        const patch =
          body.data.action === 'grant'
            ? { status: 'active', endedReason: null, ...accessWindow(grantBase(before), body.data.days, now) }
            : // 'cancelled' is the schema's ended status; endsAt = now so access stops at once.
              { status: 'cancelled', endsAt: now, endedReason: body.data.reason };
        const [after] = await tx
          .update(en)
          .set({ ...patch, updatedAt: now })
          .where(eq(en.id, before.id))
          .returning();
        const view = (e: typeof before) => ({ status: e.status, startsAt: e.startsAt, endsAt: e.endsAt });
        await auditInTx(tx, req, {
          action: body.data.action === 'grant' ? 'yoga.access_grant' : 'yoga.access_end',
          entityType: 'yoga_enrolment',
          entityId: before.id,
          reason: body.data.reason,
          changes: {
            ...(body.data.action === 'grant' ? { days: body.data.days } : {}),
            before: view(before),
            after: view(after!),
          },
        });
        return {
          id: after!.id,
          status: after!.status,
          usable: enrolmentUsable(after!, now),
          startsAt: after!.startsAt,
          endsAt: after!.endsAt,
          endedReason: after!.endedReason,
        };
      });
    } catch (err) {
      return refused(err, reply);
    }
  });

  // ---- Challenge ----

  app.get<{ Querystring: Record<string, string | undefined> }>(
    '/v1/admin/yoga/challenge/runs',
    perm('yoga.read'),
    async (req, reply) => {
      if (!db) return reply.code(503).send(NO_DB);
      const q = runListQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });
      const run = schema.yogaChallengeRuns;
      const search = profileSearch(q.data.q);
      // Level, dates and a count only: no tracker values and no quiz answers.
      const rows = await db
        .select({
          id: run.id,
          level: run.level,
          startedOn: run.startedOn,
          endedAt: run.endedAt,
          customerId: pr.id,
          customerName: pr.fullName,
          customerEmail: pr.email,
          customerPhone: pr.phone,
          completedDays: sql<number>`(select count(*)::int from ${schema.yogaChallengeCheckins} where ${schema.yogaChallengeCheckins.runId} = ${run.id})`,
        })
        .from(run)
        .leftJoin(pr, eq(pr.id, run.customerId))
        .where(search)
        .orderBy(desc(run.startedOn), asc(run.id))
        .limit(LIST_LIMIT);
      return rows.map((r) => ({
        id: r.id,
        level: r.level,
        startedOn: r.startedOn,
        endedAt: r.endedAt,
        completedDays: r.completedDays,
        customer: customerOf({ id: r.customerId, name: r.customerName, email: r.customerEmail, phone: r.customerPhone }),
      }));
    },
  );

  // The audit row is written first, in the same transaction as the read: if the view cannot be
  // recorded, nothing is returned. The row holds who looked at which run, never the values.
  app.get<{ Params: { id: string } }>(
    '/v1/admin/yoga/challenge/runs/:id/checkins',
    perm('yoga.health'),
    async (req, reply) => {
      if (!db) return reply.code(503).send(NO_DB);
      const run = schema.yogaChallengeRuns;
      const ck = schema.yogaChallengeCheckins;
      try {
        const result = await db.transaction(async (tx) => {
          const [r] = await tx.select().from(run).where(eq(run.id, req.params.id)).limit(1);
          if (!r) throw new Refusal(404, { error: 'not found' });
          await auditInTx(tx, req, { action: 'yoga.health_view', entityType: 'yoga_challenge_run', entityId: r.id });
          const checkins = await tx.select().from(ck).where(eq(ck.runId, r.id)).orderBy(asc(ck.dayNumber));
          return {
            run: { id: r.id, level: r.level, startedOn: r.startedOn, endedAt: r.endedAt, quizAnswers: r.quizAnswers },
            checkins: checkins.map((x) => ({
              dayNumber: x.dayNumber,
              mood: x.mood,
              energy: x.energy,
              waterGlasses: x.waterGlasses,
              sleepHours: Number(x.sleepHours),
              dietNote: x.dietNote,
              completedAt: x.completedAt,
            })),
          };
        });
        return reply.header('Cache-Control', 'no-store').send(result);
      } catch (err) {
        return refused(err, reply);
      }
    },
  );
}
