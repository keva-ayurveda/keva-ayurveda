/** Pure course summary rules shared by the yoga route files (no database). */

export type CourseRow = {
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  keywords: string | null;
  lengthDays: number | null;
  status: string;
  price: number | null;
  aurevaCourseId: string | null;
};

export type CourseSummary = Omit<CourseRow, 'aurevaCourseId'> & { enrollable: boolean };

/** Public shape of a course. `enrollable` needs a live course, an Aureva course id and a price above zero. Never exposes the id. */
export function toCourseSummary(row: CourseRow): CourseSummary {
  return {
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    keywords: row.keywords,
    lengthDays: row.lengthDays,
    status: row.status,
    price: row.price,
    enrollable: row.status === 'live' && !!row.aurevaCourseId && row.price !== null && row.price > 0,
  };
}
