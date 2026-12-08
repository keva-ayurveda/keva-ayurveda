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
  title: null;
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
