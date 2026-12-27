/**
 * Keeping Keva's yoga catalogue in step with Aureva's public course list (Keva-owned; see YOGA.md). Pure: no
 * database, no network; jobs/yoga-course-sync.ts runs it. Unit-tested in src/yoga-course-sync.test.ts.
 *
 * What a sync does, and no more:
 *  - a course Keva knows (by Aureva id) follows Aureva between `live` and `coming_soon`. A `hidden` course is never
 *    touched, and a course is never made `live` without a price;
 *  - a course Keva holds without an Aureva id, whose slug is Aureva's id with hyphens, gets the id (status unchanged);
 *  - a course Keva does not know is added `hidden`, with Aureva's text and monthly price, in the first category:
 *    Aureva's list has no category, so staff place it and publish it in Admin -> Yoga.
 * Titles, text and prices of known courses are never changed: staff edit those. Nothing is ever deleted.
 */
import type { AurevaCourse } from './aureva';

export type SyncCourseRow = { id: string; slug: string; status: string; price: number | null; aurevaCourseId: string | null };

export type CourseSyncPlan = {
  setStatus: { id: string; status: 'live' | 'coming_soon' }[];
  setAurevaId: { id: string; aurevaCourseId: string }[];
  add: {
    slug: string;
    title: string;
    subtitle: string | null;
    description: string | null;
    lengthDays: number | null;
    /** Paise per month, from Aureva's own price; staff confirm it before publishing. */
    price: number | null;
    aurevaCourseId: string;
  }[];
};

export const slugForAurevaId = (courseId: string): string => courseId.replace(/_/g, '-');

export function planCourseSync(ours: SyncCourseRow[], theirs: AurevaCourse[]): CourseSyncPlan {
  const plan: CourseSyncPlan = { setStatus: [], setAurevaId: [], add: [] };
  const byAurevaId = new Map(ours.filter((c) => c.aurevaCourseId).map((c) => [c.aurevaCourseId!, c]));
  const bySlug = new Map(ours.map((c) => [c.slug, c]));
  const seen = new Set<string>();
  for (const t of theirs) {
    if (seen.has(t.courseId)) continue;
    seen.add(t.courseId);
    const known = byAurevaId.get(t.courseId);
    if (known) {
      if (known.status === 'hidden' || known.status === t.status) continue;
      if (t.status === 'live' && !(known.price !== null && known.price > 0)) continue;
      plan.setStatus.push({ id: known.id, status: t.status });
      continue;
    }
    const slug = slugForAurevaId(t.courseId);
    const sameSlug = bySlug.get(slug);
    if (sameSlug) {
      // Only fill an empty id: a course already tied to another Aureva id is left alone.
      if (!sameSlug.aurevaCourseId) plan.setAurevaId.push({ id: sameSlug.id, aurevaCourseId: t.courseId });
      continue;
    }
    plan.add.push({
      slug,
      title: t.name,
      subtitle: t.subtitle,
      description: t.description,
      lengthDays: t.days,
      price: t.pricePerMonth !== null ? t.pricePerMonth * 100 : null,
      aurevaCourseId: t.courseId,
    });
  }
  return plan;
}

export const planIsEmpty = (p: CourseSyncPlan): boolean => !p.setStatus.length && !p.setAurevaId.length && !p.add.length;
