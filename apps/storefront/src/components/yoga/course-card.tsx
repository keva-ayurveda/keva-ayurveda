import Link from "next/link";
import type { YogaCourseSummary } from "@store/storefront-kit";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { PriceTag } from "@/components/yoga/price-tag";
import { categoryIcon } from "@/components/yoga/yoga-icons";
import { cn } from "@/lib/cn";

/**
 * A live course in the catalogue: a small rounded card with the category's line drawing, title,
 * subtitle and two lines of description, then the length, the price and a "View course" line. The whole card is one
 * link to the course page. Courses that are coming soon are listed as rows instead (see course-search.tsx).
 */
export function CourseCard({ course, categorySlug, className }: { course: YogaCourseSummary; categorySlug: string; className?: string }) {
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col rounded-2xl border border-forest-900/10 bg-white/80 p-5 transition-[background-color,border-color,box-shadow] duration-300 hover:border-sage hover:bg-white hover:shadow-soft motion-reduce:transition-none",
        "has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:outline-offset-2 has-[[data-card-link]:focus-visible]:outline-gold-500",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <TreatmentIcon icon={categoryIcon(categorySlug)} plain />
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold leading-snug tracking-tight text-forest-900">
            <Link href={`/yoga/courses/${course.slug}`} data-card-link className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']">
              {course.title}
            </Link>
          </h3>
          {course.subtitle && <p className="text-sm font-semibold text-gold-700">{course.subtitle}</p>}
        </div>
      </div>
      {course.description && <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-ink-soft">{course.description}</p>}
      {/* the spacer keeps the footer on the card's bottom edge when cards in a row differ in height */}
      <div aria-hidden className="min-h-4 flex-1" />
      {/* price with the length under it on the left, "View course" on the right */}
      <div className="flex items-end justify-between gap-4 border-t border-forest-900/10 pt-3">
        <div>
          <PriceTag price={course.enrollable ? course.price : null} className="font-sans text-base font-semibold leading-tight" />
          {course.lengthDays ? <p className="text-sm text-ink-soft">{course.lengthDays} days</p> : null}
        </div>
        <span aria-hidden className="text-sm font-semibold text-gold-700 group-hover:underline">
          View course
        </span>
      </div>
    </article>
  );
}
