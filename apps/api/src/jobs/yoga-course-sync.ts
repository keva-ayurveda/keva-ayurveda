import { asc, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { aurevaCoursesConfigured, fetchAurevaCourses } from '../lib/aureva';
import { isFeatureEnabled } from '../lib/feature-flags';
import { purgeYogaTag } from '../lib/storefront-cache';
import { planCourseSync, planIsEmpty } from '../lib/yoga-course-sync';
import { isMissingTable } from '../lib/yoga-payments';
import type { JobLogger } from './index';

const EVERY_MS = 6 * 60 * 60_000; // Aureva asks for at least once a day
const INITIAL_DELAY_MS = 90_000;

/**
 * Reads Aureva's public course list and applies `planCourseSync` (lib/yoga-course-sync.ts). Every write is
 * idempotent, so two instances are safe: a status is set to a fixed value, an id only fills an empty one, and a new
 * course is skipped when its slug already exists. Does nothing without `AUREVA_COURSES_URL`, while `yoga_courses`
 * is off, or when the list cannot be read (the catalogue then stays as it is).
 */
export async function runYogaCourseSync(log: JobLogger): Promise<void> {
  const conn = db;
  if (!conn || !aurevaCoursesConfigured) return;
  if (!(await isFeatureEnabled('yoga_courses'))) return;
  const theirs = await fetchAurevaCourses();
  if (!theirs) {
    log.info('yoga course sync: list not readable, nothing changed');
    return;
  }
  const c = schema.yogaCourses;
  const ours = await conn
    .select({ id: c.id, slug: c.slug, status: c.status, price: c.price, aurevaCourseId: c.aurevaCourseId })
    .from(c);
  const plan = planCourseSync(ours, theirs);
  if (planIsEmpty(plan)) return;

  const now = new Date();
  for (const s of plan.setStatus) await conn.update(c).set({ status: s.status, updatedAt: now }).where(eq(c.id, s.id));
  for (const s of plan.setAurevaId) await conn.update(c).set({ aurevaCourseId: s.aurevaCourseId, updatedAt: now }).where(eq(c.id, s.id));
  let added = 0;
  if (plan.add.length) {
    const [category] = await conn
      .select({ id: schema.yogaCategories.id })
      .from(schema.yogaCategories)
      .orderBy(asc(schema.yogaCategories.position))
      .limit(1);
    if (category) {
      const rows = await conn
        .insert(c)
        .values(plan.add.map((a) => ({ ...a, categoryId: category.id, status: 'hidden' })))
        .onConflictDoNothing({ target: c.slug })
        .returning({ id: c.id });
      added = rows.length;
    }
  }
  log.info(`yoga course sync: ${plan.setStatus.length} status, ${plan.setAurevaId.length} id, ${added} added (hidden)`);
  if (plan.setStatus.length) void purgeYogaTag((_o, msg) => log.info(`storefront purge: ${msg ?? 'failed'}`));
}

export function startYogaCourseSync(log: JobLogger): void {
  if (!db || !aurevaCoursesConfigured) return;
  const tick = () =>
    void runYogaCourseSync(log).catch((err) => {
      if (!isMissingTable(err)) log.error(err);
    });
  const start = setTimeout(() => {
    tick();
    const timer = setInterval(tick, EVERY_MS);
    timer.unref?.();
  }, INITIAL_DELAY_MS);
  start.unref?.();
}
