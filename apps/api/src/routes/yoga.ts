import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requireAuth } from '../lib/auth';
import { isFeatureEnabled } from '../lib/feature-flags';
import { yogaCustomerLimit, yogaEnrolRoutes } from './yoga-enrol';
import { completeLessonInput, enrolmentUsable, lessonStates, type LessonState } from '../lib/yoga';

/**
 * Yoga courses (Keva-owned; see YOGA.md). Course catalogue, and the signed-in learner's lessons.
 *
 * Public (no auth):
 *   GET /v1/yoga/catalog                 { categories: { slug, name, courses: CourseSummary[] }[] }
 *   GET /v1/yoga/courses/:slug           CourseSummary + lessons (day, title, status) + active price options
 *   GET /v1/yoga/slugs                   { slug, updatedAt }[] for the sitemap
 * Customer (Bearer token):
 *   GET  /v1/yoga/me/enrolments
 *   GET  /v1/yoga/me/courses/:slug
 *   GET  /v1/yoga/me/courses/:slug/days/:day
 *   POST /v1/yoga/me/courses/:slug/days/:day/complete   { watched?: boolean }
 *   POST /v1/yoga/enrol, /v1/yoga/enrol/verify          see routes/yoga-enrol.ts (also needs `yoga_payments`)
 *
 * Every route answers 404 { error: 'not_found' } while the `yoga_courses` flag is off. Hidden
 * courses are invisible. Video fields never appear in a public response; a customer gets them
 * only from lessonPayload, once lessonAccess says 'ok'. Decisions live in the exported helpers.
 */

const NO_DB = { error: 'database not configured' } as const;

export type CourseRow = {
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  keywords: string | null;
  lengthDays: number | null;
  status: string;
};

export type CourseSummary = CourseRow & {
  enrollable: boolean;
  priceFrom: { amount: number; accessDays: number } | null;
};

/** The public shape of a course. `enrollable` needs a live course, a ready lesson and an active price. */
export function toCourseSummary(
  row: CourseRow,
  lessons: { status: string }[],
  options: { amount: number; accessDays: number; isActive: boolean }[],
): CourseSummary {
  const active = options.filter((o) => o.isActive);
  const cheapest = active.reduce<(typeof active)[number] | null>(
    (best, o) => (best === null || o.amount < best.amount ? o : best),
    null,
  );
  const hasReady = lessons.some((l) => l.status === 'ready');
  return {
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    keywords: row.keywords,
    lengthDays: row.lengthDays,
    status: row.status,
    enrollable: row.status === 'live' && hasReady && cheapest !== null,
    priceFrom: cheapest ? { amount: cheapest.amount, accessDays: cheapest.accessDays } : null,
  };
}

/** One lesson for a learner who already has access. The only place video fields leave the API. */
export function lessonPayload(
  lesson: { dayNumber: number; title: string | null; videoProvider: string | null; videoRef: string | null },
  state: LessonState,
  videosEnabled: boolean,
) {
  const video =
    videosEnabled && lesson.videoProvider && lesson.videoRef
      ? { provider: lesson.videoProvider, ref: lesson.videoRef }
      : null;
  return { dayNumber: lesson.dayNumber, title: lesson.title, state, video };
}

/** A lesson opens only with a usable enrolment, and only when it is open or done. */
export function lessonAccess(
  enrolment: { status: string; endsAt: Date | null } | null,
  state: LessonState,
  now: Date,
): 'ok' | 'no_access' | 'locked' {
  if (!enrolment || !enrolmentUsable(enrolment, now)) return 'no_access';
  return state === 'open' || state === 'done' ? 'ok' : 'locked';
}

export function canComplete(args: {
  state: LessonState;
  hasVideo: boolean;
  videosEnabled: boolean;
  watched: boolean | undefined;
}): 'ok' | 'already_done' | 'locked' | 'watch_required' {
  if (args.state === 'done') return 'already_done';
  if (args.state !== 'open') return 'locked';
  if (args.videosEnabled && args.hasVideo && args.watched !== true) return 'watch_required';
  return 'ok';
}

async function videosEnabled(): Promise<boolean> {
  const [row] = await db!
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, 'yoga'))
    .limit(1);
  const v = row?.value as { videosEnabled?: unknown } | null | undefined;
  return v?.videosEnabled === true;
}

const userIdOf = (req: FastifyRequest) => (req as FastifyRequest & { userId?: string }).userId!;
const dayOf = (v: string) => (/^\d{1,4}$/.test(v) ? Number(v) : null);

const summaryColumns = {
  id: schema.yogaCourses.id,
  slug: schema.yogaCourses.slug,
  title: schema.yogaCourses.title,
  subtitle: schema.yogaCourses.subtitle,
  description: schema.yogaCourses.description,
  keywords: schema.yogaCourses.keywords,
  lengthDays: schema.yogaCourses.lengthDays,
  status: schema.yogaCourses.status,
};

/** Learner's view of one course: course row, enrolment, lessons and per-day states. */
async function learnerCourse(customerId: string, slug: string, now: Date) {
  const [c] = await db!
    .select({ id: schema.yogaCourses.id })
    .from(schema.yogaCourses)
    .where(and(eq(schema.yogaCourses.slug, slug), ne(schema.yogaCourses.status, 'hidden')))
    .limit(1);
  if (!c) return null;
  const [enrolment] = await db!
    .select({
      id: schema.yogaEnrolments.id,
      status: schema.yogaEnrolments.status,
      endsAt: schema.yogaEnrolments.endsAt,
    })
    .from(schema.yogaEnrolments)
    .where(and(eq(schema.yogaEnrolments.customerId, customerId), eq(schema.yogaEnrolments.courseId, c.id)))
    .limit(1);
  const lessons = await db!
    .select({
      dayNumber: schema.yogaLessons.dayNumber,
      title: schema.yogaLessons.title,
      status: schema.yogaLessons.status,
      videoProvider: schema.yogaLessons.videoProvider,
      videoRef: schema.yogaLessons.videoRef,
    })
    .from(schema.yogaLessons)
    .where(eq(schema.yogaLessons.courseId, c.id))
    .orderBy(asc(schema.yogaLessons.dayNumber));
  const progress = enrolment
    ? await db!
        .select({ dayNumber: schema.yogaLessonProgress.dayNumber, completedAt: schema.yogaLessonProgress.completedAt })
        .from(schema.yogaLessonProgress)
        .where(eq(schema.yogaLessonProgress.enrolmentId, enrolment.id))
    : [];
  const states = lessonStates(
    lessons.map((l) => ({ dayNumber: l.dayNumber, status: l.status as 'ready' | 'coming_soon' })),
    progress,
    now,
  );
  return { enrolment: enrolment ?? null, lessons, states };
}

const daysOut = (
  lessons: { dayNumber: number; title: string | null }[],
  states: { dayNumber: number; state: LessonState; opensAt: Date | null }[],
) =>
  states.map((s) => ({
    dayNumber: s.dayNumber,
    title: lessons.find((l) => l.dayNumber === s.dayNumber)?.title ?? null,
    state: s.state,
    opensAt: s.opensAt,
  }));

export async function yogaRoutes(app: FastifyInstance) {
  app.register(async (yoga) => {
    // Flag first, then database; runs before auth so a switched-off module is 404 for everyone.
    yoga.addHook('onRequest', async (_req, reply) => {
      if (!(await isFeatureEnabled('yoga_courses'))) return reply.code(404).send({ error: 'not_found' });
      if (!db) return reply.code(503).send(NO_DB);
    });

    // ---------- public ----------

    yoga.get('/v1/yoga/catalog', async () => {
      const [cats, courses, lessons, options] = await Promise.all([
        db!.select().from(schema.yogaCategories).orderBy(asc(schema.yogaCategories.position)),
        db!
          .select({ ...summaryColumns, categoryId: schema.yogaCourses.categoryId })
          .from(schema.yogaCourses)
          .where(ne(schema.yogaCourses.status, 'hidden'))
          .orderBy(asc(schema.yogaCourses.position)),
        db!
          .select({ courseId: schema.yogaLessons.courseId, status: schema.yogaLessons.status })
          .from(schema.yogaLessons),
        db!
          .select({
            courseId: schema.yogaPriceOptions.courseId,
            amount: schema.yogaPriceOptions.amount,
            accessDays: schema.yogaPriceOptions.accessDays,
            isActive: schema.yogaPriceOptions.isActive,
          })
          .from(schema.yogaPriceOptions),
      ]);
      return {
        categories: cats
          .map((cat) => ({
            slug: cat.slug,
            name: cat.name,
            courses: courses
              .filter((c) => c.categoryId === cat.id)
              .map((c) =>
                toCourseSummary(
                  c,
                  lessons.filter((l) => l.courseId === c.id),
                  options.filter((o) => o.courseId === c.id),
                ),
              ),
          }))
          .filter((cat) => cat.courses.length > 0),
      };
    });

    yoga.get<{ Params: { slug: string } }>('/v1/yoga/courses/:slug', async (req, reply) => {
      const [c] = await db!
        .select(summaryColumns)
        .from(schema.yogaCourses)
        .where(and(eq(schema.yogaCourses.slug, req.params.slug), ne(schema.yogaCourses.status, 'hidden')))
        .limit(1);
      if (!c) return reply.code(404).send({ error: 'not_found' });
      const [lessons, options] = await Promise.all([
        db!
          .select({
            dayNumber: schema.yogaLessons.dayNumber,
            title: schema.yogaLessons.title,
            status: schema.yogaLessons.status,
          })
          .from(schema.yogaLessons)
          .where(eq(schema.yogaLessons.courseId, c.id))
          .orderBy(asc(schema.yogaLessons.dayNumber)),
        db!
          .select({
            id: schema.yogaPriceOptions.id,
            label: schema.yogaPriceOptions.label,
            amount: schema.yogaPriceOptions.amount,
            accessDays: schema.yogaPriceOptions.accessDays,
            isActive: schema.yogaPriceOptions.isActive,
          })
          .from(schema.yogaPriceOptions)
          .where(and(eq(schema.yogaPriceOptions.courseId, c.id), eq(schema.yogaPriceOptions.isActive, true)))
          .orderBy(asc(schema.yogaPriceOptions.position)),
      ]);
      return {
        ...toCourseSummary(c, lessons, options),
        lessons,
        priceOptions: options.map(({ id, label, amount, accessDays }) => ({ id, label, amount, accessDays })),
      };
    });

    yoga.get('/v1/yoga/slugs', async () =>
      db!
        .select({ slug: schema.yogaCourses.slug, updatedAt: schema.yogaCourses.updatedAt })
        .from(schema.yogaCourses)
        .where(ne(schema.yogaCourses.status, 'hidden'))
        .orderBy(asc(schema.yogaCourses.slug)),
    );

    // ---------- customer ----------

    yoga.register(async (me) => {
      me.addHook('preHandler', requireAuth);
      // Paying for a course; also needs the yoga_payments flag (checked inside).
      me.register(yogaEnrolRoutes, { toCourseSummary });

      me.get('/v1/yoga/me/enrolments', async (req) => {
        const now = new Date();
        const rows = await db!
          .select({
            id: schema.yogaEnrolments.id,
            status: schema.yogaEnrolments.status,
            endsAt: schema.yogaEnrolments.endsAt,
            courseSlug: schema.yogaCourses.slug,
            title: schema.yogaCourses.title,
            lengthDays: schema.yogaCourses.lengthDays,
          })
          .from(schema.yogaEnrolments)
          .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, schema.yogaEnrolments.courseId))
          .where(eq(schema.yogaEnrolments.customerId, userIdOf(req)))
          .orderBy(asc(schema.yogaCourses.position));
        const counts = rows.length
          ? await db!
              .select({
                enrolmentId: schema.yogaLessonProgress.enrolmentId,
                n: sql<number>`count(*)::int`,
              })
              .from(schema.yogaLessonProgress)
              .where(
                inArray(
                  schema.yogaLessonProgress.enrolmentId,
                  rows.map((r) => r.id),
                ),
              )
              .groupBy(schema.yogaLessonProgress.enrolmentId)
          : [];
        return rows
          .filter((r) => r.status !== 'pending')
          .map((r) => ({
            courseSlug: r.courseSlug,
            title: r.title,
            usable: enrolmentUsable(r, now),
            endsAt: r.endsAt,
            completedDays: counts.find((c) => c.enrolmentId === r.id)?.n ?? 0,
            lengthDays: r.lengthDays,
          }));
      });

      me.get<{ Params: { slug: string } }>('/v1/yoga/me/courses/:slug', async (req, reply) => {
        const now = new Date();
        const c = await learnerCourse(userIdOf(req), req.params.slug, now);
        if (!c) return reply.code(404).send({ error: 'not_found' });
        const usable = c.enrolment && enrolmentUsable(c.enrolment, now);
        return {
          enrolment: c.enrolment ? { usable: !!usable, endsAt: c.enrolment.endsAt } : null,
          days: daysOut(c.lessons, c.states),
        };
      });

      me.get<{ Params: { slug: string; day: string } }>('/v1/yoga/me/courses/:slug/days/:day', async (req, reply) => {
        const day = dayOf(req.params.day);
        if (day === null) return reply.code(404).send({ error: 'not_found' });
        const now = new Date();
        const c = await learnerCourse(userIdOf(req), req.params.slug, now);
        const lesson = c?.lessons.find((l) => l.dayNumber === day);
        const state = c?.states.find((s) => s.dayNumber === day)?.state;
        if (!c || !lesson || !state) return reply.code(404).send({ error: 'not_found' });
        const access = lessonAccess(c.enrolment, state, now);
        if (access !== 'ok') return reply.code(403).send({ error: access });
        return lessonPayload(lesson, state, await videosEnabled());
      });

      me.post<{ Params: { slug: string; day: string } }>(
        '/v1/yoga/me/courses/:slug/days/:day/complete',
        { config: { rateLimit: yogaCustomerLimit('yoga-complete', 30) } },
        async (req, reply) => {
          const day = dayOf(req.params.day);
          const body = completeLessonInput.safeParse(req.body ?? {});
          if (day === null || !body.success) return reply.code(400).send({ error: 'invalid' });
          const now = new Date();
          const customerId = userIdOf(req);
          const c = await learnerCourse(customerId, req.params.slug, now);
          const lesson = c?.lessons.find((l) => l.dayNumber === day);
          const state = c?.states.find((s) => s.dayNumber === day)?.state;
          if (!c || !lesson || !state) return reply.code(404).send({ error: 'not_found' });
          const access = lessonAccess(c.enrolment, state, now);
          if (access !== 'ok') return reply.code(403).send({ error: access });
          const enabled = await videosEnabled();
          const verdict = canComplete({
            state,
            hasVideo: !!(lesson.videoProvider && lesson.videoRef),
            videosEnabled: enabled,
            watched: body.data.watched,
          });
          if (verdict === 'locked') return reply.code(403).send({ error: 'locked' });
          if (verdict === 'watch_required') return reply.code(409).send({ error: 'watch_required' });
          if (verdict === 'ok') {
            await db!
              .insert(schema.yogaLessonProgress)
              .values({ enrolmentId: c.enrolment!.id, dayNumber: day, completedAt: now })
              .onConflictDoNothing();
          }
          const after = await learnerCourse(customerId, req.params.slug, now);
          return { days: daysOut(after!.lessons, after!.states) };
        },
      );
    });
  });
}
