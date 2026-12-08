/** Pure course summary rules shared by the yoga route files (no database). */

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
