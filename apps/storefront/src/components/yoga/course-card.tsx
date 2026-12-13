import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { YogaCourseSummary } from "@store/storefront-kit";
import { Badge } from "@/components/ui/badge";
import { PriceTag } from "@/components/yoga/price-tag";
import { cn } from "@/lib/cn";

/** A course in the catalogue. The whole card is one link to the course page. "Coming soon" is text, not only colour. */
export function CourseCard({ course, className }: { course: YogaCourseSummary; className?: string }) {
  const soon = course.status === "coming_soon";
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col gap-3 rounded-[1.75rem] border border-forest-900/10 bg-white/75 p-5 shadow-soft transition-[translate,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:p-6",
        "hover:-translate-y-1 hover:border-sage/60 hover:shadow-lift motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        "has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:outline-offset-4 has-[[data-card-link]:focus-visible]:outline-gold-500",
        className,
      )}
    >
      <h3 className="font-display text-xl font-semibold leading-snug tracking-tight text-forest-900">
        <Link
          href={`/yoga/courses/${course.slug}`}
          data-card-link
          className="outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-gold-700"
        >
          {course.title}
        </Link>
      </h3>
      {course.subtitle && <p className="text-[15px] font-medium text-ink-soft">{course.subtitle}</p>}
      {course.description && <p className="line-clamp-3 text-[15px] leading-relaxed text-ink-soft">{course.description}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
        {course.lengthDays ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-ink-soft">
            <CalendarDays aria-hidden className="size-4" strokeWidth={1.75} />
            {course.lengthDays} days
          </span>
        ) : null}
        {soon ? (
          <Badge variant="outline" className="h-7 border-forest-900/40 bg-white px-3 text-sm text-forest-900">
            Coming soon
          </Badge>
        ) : (
          <PriceTag price={course.enrollable ? course.priceFrom : null} />
        )}
      </div>
    </article>
  );
}
