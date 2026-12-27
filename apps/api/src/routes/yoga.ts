import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asc, eq, and, ne } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { requireAuth } from '../lib/auth';
import { isFeatureEnabled } from '../lib/feature-flags';
import { yogaEnrolRoutes } from './yoga-enrol';
import { toCourseSummary } from '../lib/yoga-course';
import { learnerVisibleEnrolment } from '../lib/yoga';
import { accessEnded, renewable } from '../lib/yoga-aureva-rules';

/**
 * Yoga courses (Keva-owned; see YOGA.md). Keva sells the course; Aureva Yoga delivers it, so there are no lessons here.
 *
 * Public (no auth):
 *   GET /v1/yoga/catalog                 { categories: { slug, name, courses: CourseSummary[] }[] }
 *   GET /v1/yoga/courses/:slug           CourseSummary
 *   GET /v1/yoga/slugs                   { slug, updatedAt }[] for the sitemap
 * Customer (Bearer token):
 *   GET  /v1/yoga/me/enrolments          { courseSlug, title, status: 'active' | 'ended' | 'cancelled', paidAt, endsAt,
 *                                          renewable, loginEmailFailed }[]
 *   POST /v1/yoga/enrol, /v1/yoga/enrol/verify          see routes/yoga-enrol.ts (also needs `yoga_payments`)
 *
 * Every route answers 404 { error: 'not_found' } while the `yoga_courses` flag is off. Hidden courses are invisible.
 * The Aureva course id never leaves the API.
 */

const NO_DB = { error: 'database not configured' } as const;

const userIdOf = (req: FastifyRequest) => (req as FastifyRequest & { userId?: string }).userId!;

const summaryColumns = {
  slug: schema.yogaCourses.slug,
  title: schema.yogaCourses.title,
  subtitle: schema.yogaCourses.subtitle,
  description: schema.yogaCourses.description,
  keywords: schema.yogaCourses.keywords,
  lengthDays: schema.yogaCourses.lengthDays,
  status: schema.yogaCourses.status,
  price: schema.yogaCourses.price,
  aurevaCourseId: schema.yogaCourses.aurevaCourseId,
};

export async function yogaRoutes(app: FastifyInstance) {
  app.register(async (yoga) => {
    // Flag first, then database; runs before auth so a switched-off module is 404 for everyone.
    yoga.addHook('onRequest', async (_req, reply) => {
      if (!(await isFeatureEnabled('yoga_courses'))) return reply.code(404).send({ error: 'not_found' });
      if (!db) return reply.code(503).send(NO_DB);
    });

    // ---------- public ----------

    yoga.get('/v1/yoga/catalog', async () => {
      const [cats, courses] = await Promise.all([
        db!.select().from(schema.yogaCategories).orderBy(asc(schema.yogaCategories.position)),
        db!
          .select({ ...summaryColumns, categoryId: schema.yogaCourses.categoryId })
          .from(schema.yogaCourses)
          .where(ne(schema.yogaCourses.status, 'hidden'))
          .orderBy(asc(schema.yogaCourses.position)),
      ]);
      return {
        categories: cats
          .map((cat) => ({
            slug: cat.slug,
            name: cat.name,
            courses: courses.filter((c) => c.categoryId === cat.id).map(toCourseSummary),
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
      return toCourseSummary(c);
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
      me.register(yogaEnrolRoutes);

      me.get('/v1/yoga/me/enrolments', async (req) => {
        const rows = await db!
          .select({
            status: schema.yogaEnrolments.status,
            startsAt: schema.yogaEnrolments.startsAt,
            endsAt: schema.yogaEnrolments.endsAt,
            aurevaEmailSent: schema.yogaEnrolments.aurevaEmailSent,
            courseSlug: schema.yogaCourses.slug,
            title: schema.yogaCourses.title,
          })
          .from(schema.yogaEnrolments)
          .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, schema.yogaEnrolments.courseId))
          .where(eq(schema.yogaEnrolments.customerId, userIdOf(req)))
          .orderBy(asc(schema.yogaCourses.position));
        // A pending (unpaid) enrolment is no enrolment for the learner routes.
        // `ended`: paid for, and the months paid are over. Access ends by itself at the partner; the customer renews.
        const now = new Date();
        return rows
          .filter((r) => learnerVisibleEnrolment(r))
          .map((r) => {
            const cancelled = r.status === 'cancelled';
            return {
              courseSlug: r.courseSlug,
              title: r.title,
              status: cancelled ? ('cancelled' as const) : accessEnded(r.endsAt, now) ? ('ended' as const) : ('active' as const),
              paidAt: r.startsAt ? r.startsAt.toISOString() : null,
              endsAt: !cancelled && r.endsAt ? r.endsAt.toISOString() : null,
              /** Whether paying again is offered now: access has ended or ends within the renew window. */
              renewable: !cancelled && renewable(r.endsAt, now),
              /** The partner could not email the login link: show the customer how to set a password. */
              loginEmailFailed: !cancelled && r.aurevaEmailSent === false,
            };
          });
      });
    });
  });
}
