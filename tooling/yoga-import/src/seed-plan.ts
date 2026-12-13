/**
 * Pure decisions for seeding the yoga tables from data/catalog.json. No database import here, so
 * every rule can be tested without a connection. Rows refer to each other by slug; seed.ts maps
 * slugs to ids when it writes.
 */
import type { Catalog } from './extract.js';

/** Paise. These constants are the only source of price amounts. */
export const PRICE_ONE_MONTH = 199900;
export const PRICE_ONE_MONTH_PREGNANCY = 249900;
export const PRICE_THREE_MONTHS = 349900;

export interface PlanCategory {
  slug: string;
  name: string;
  position: number;
}
export interface PlanCourse {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  lengthDays: number | null;
  categorySlug: string;
  status: 'live' | 'coming_soon';
  position: number;
}
export interface PlanLesson {
  courseSlug: string;
  dayNumber: number;
  title: string | null;
  videoProvider: 'vimeo' | null;
  videoRef: string | null;
  status: 'ready' | 'coming_soon';
}
export interface PlanPriceOption {
  courseSlug: string;
  label: string;
  amount: number;
  accessDays: number;
  isActive: boolean;
  position: number;
}
export interface SeedPlan {
  categories: PlanCategory[];
  courses: PlanCourse[];
  lessons: PlanLesson[];
  priceOptions: PlanPriceOption[];
}

export function buildSeedPlan(catalog: Catalog): SeedPlan {
  const categories = catalog.categories.map((c) => ({ slug: c.slug, name: c.name, position: c.position }));
  const courses: PlanCourse[] = [];
  const lessons: PlanLesson[] = [];
  const priceOptions: PlanPriceOption[] = [];

  catalog.courses.forEach((c, index) => {
    courses.push({
      slug: c.slug,
      title: c.title,
      subtitle: c.subtitle,
      description: c.description,
      lengthDays: c.lengthDays,
      categorySlug: c.categorySlug,
      status: c.status,
      position: index,
    });
    for (const l of c.lessons) {
      const ready = Boolean(l.videoRef);
      lessons.push({
        courseSlug: c.slug,
        dayNumber: l.dayNumber,
        title: null,
        videoProvider: ready ? 'vimeo' : null,
        videoRef: ready ? l.videoRef : null,
        status: ready ? 'ready' : 'coming_soon',
      });
    }
    if (c.status !== 'live') return;
    priceOptions.push({
      courseSlug: c.slug,
      label: '1 month',
      amount: c.pregnancy ? PRICE_ONE_MONTH_PREGNANCY : PRICE_ONE_MONTH,
      accessDays: 30,
      isActive: true,
      position: 0,
    });
    if (!c.pregnancy) {
      priceOptions.push({
        courseSlug: c.slug,
        label: '3 months',
        amount: PRICE_THREE_MONTHS,
        accessDays: 90,
        isActive: false,
        position: 1,
      });
    }
  });

  return { categories, courses, lessons, priceOptions };
}

/**
 * What `--force` may change on an EXISTING row. Only catalogue text is refreshed; anything an
 * admin owns (course status, attached videos, titles, prices, the active flag) is never touched.
 * Each function returns the columns to set, or null for "change nothing".
 */
export function categoryForceSet(p: PlanCategory) {
  return { name: p.name, position: p.position };
}

/** Never includes `status`: an admin may have hidden the course. `categoryId` is resolved by the caller. */
export function courseForceSet(p: PlanCourse, categoryId: string) {
  return {
    title: p.title,
    subtitle: p.subtitle,
    description: p.description,
    lengthDays: p.lengthDays,
    categoryId,
    position: p.position,
  };
}

export function lessonForceSet(planned: PlanLesson) {
  // No video in the JSON: leave an existing lesson (and any video an admin attached) alone.
  if (!planned.videoRef) return null;
  const set: { videoProvider: 'vimeo' | null; videoRef: string; status: 'ready'; title?: string } = {
    videoProvider: 'vimeo',
    videoRef: planned.videoRef,
    status: 'ready',
  };
  // Never overwrite an existing title with null.
  if (planned.title) set.title = planned.title;
  return set;
}

/**
 * Price options are written only for courses the same run created. A course that already exists keeps whatever
 * options the admin left it (renamed, replaced or removed), so a re-run can never put an old price back on sale.
 */
export function priceOptionsToInsert(plan: SeedPlan, createdCourseSlugs: ReadonlySet<string>): PlanPriceOption[] {
  return plan.priceOptions.filter((o) => createdCourseSlugs.has(o.courseSlug));
}

/** Price options are never updated once created: prices and the active flag belong to the admin. */
export function priceOptionForceSet(_planned: PlanPriceOption): null {
  return null;
}
