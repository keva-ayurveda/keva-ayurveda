/**
 * Pure decisions for seeding the yoga tables from data/catalog.json. No database import here, so
 * every rule can be tested without a connection. Rows refer to each other by slug; seed.ts maps
 * slugs to ids when it writes.
 *
 * Keva only sells the courses (Aureva Yoga delivers them), so the plan is categories and courses.
 */
/** A course category as saved in data/catalog.json. */
export interface Category {
  slug: string;
  name: string;
  position: number;
}

/** What data/catalog.json holds for each course. Prices are integer paise. */
export interface SeedCatalogCourse {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  lengthDays: number | null;
  categorySlug: string;
  status: 'live' | 'coming_soon' | 'hidden';
  pregnancy: boolean;
  /** Course ID on Aureva Yoga's side; null when Aureva has none (the course stays hidden). */
  aurevaCourseId: string | null;
  price: number;
}
export interface SeedCatalog {
  categories: Category[];
  courses: SeedCatalogCourse[];
}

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
  status: 'live' | 'coming_soon' | 'hidden';
  aurevaCourseId: string | null;
  /** Paise. */
  price: number;
  position: number;
}
export interface SeedPlan {
  categories: PlanCategory[];
  courses: PlanCourse[];
}

export function buildSeedPlan(catalog: SeedCatalog): SeedPlan {
  const categories = catalog.categories.map((c) => ({ slug: c.slug, name: c.name, position: c.position }));
  const courses = catalog.courses.map(
    (c, index): PlanCourse => ({
      slug: c.slug,
      title: c.title,
      subtitle: c.subtitle,
      description: c.description,
      lengthDays: c.lengthDays,
      categorySlug: c.categorySlug,
      status: c.status,
      aurevaCourseId: c.aurevaCourseId,
      price: c.price,
      position: index,
    }),
  );
  return { categories, courses };
}

/**
 * What `--force` may change on an EXISTING row. Only catalogue text is refreshed; anything an
 * admin owns (course status, price, Aureva course ID) is never touched.
 */
export function categoryForceSet(p: PlanCategory) {
  return { name: p.name, position: p.position };
}

/** Never includes `status`, `price` or `aurevaCourseId`. `categoryId` is resolved by the caller. */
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
