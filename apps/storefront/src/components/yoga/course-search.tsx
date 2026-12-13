"use client";

import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { YogaCatalogCategory, YogaCourseSummary } from "@store/storefront-kit";
import { Input } from "@/components/ui/input";
import { CourseCard } from "@/components/yoga/course-card";

const haystack = (c: YogaCourseSummary) =>
  [c.title, c.subtitle, c.description, c.keywords].filter(Boolean).join(" ").toLowerCase();

/**
 * The catalogue with a search box. Filters in the browser over title, subtitle, description and
 * keywords; the text stays in this component (never in the URL or an analytics event).
 */
export function CourseSearch({ categories }: { categories: YogaCatalogCategory[] }) {
  const inputId = useId();
  const [query, setQuery] = useState("");

  const index = useMemo(
    () => categories.map((cat) => ({ cat, courses: cat.courses.map((course) => ({ course, text: haystack(course) })) })),
    [categories],
  );

  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = index
    .map(({ cat, courses }) => ({
      ...cat,
      courses: courses.filter(({ text }) => terms.every((t) => text.includes(t))).map(({ course }) => course),
    }))
    .filter((cat) => cat.courses.length > 0);
  const total = shown.reduce((n, cat) => n + cat.courses.length, 0);

  return (
    <div>
      <div className="max-w-xl">
        <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-forest-900">
          Search courses
        </label>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-soft" strokeWidth={1.75} />
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Back pain, pregnancy, sleep…"
            autoComplete="off"
            className="h-12 rounded-full border-forest-900/25 bg-white pl-12 pr-5 text-base text-forest-900 placeholder:text-ink-soft focus-visible:border-gold-500 focus-visible:ring-gold-500 md:text-base"
          />
        </div>
        <p role="status" aria-live="polite" className="mt-2 min-h-6 text-sm text-ink-soft">
          {terms.length > 0 ? `${total} ${total === 1 ? "course" : "courses"} found` : ""}
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="mt-10 rounded-3xl border border-forest-900/10 bg-white/75 p-8 text-center text-ink-soft">
          No course matches that search. Try a shorter word, such as “back” or “sleep”.
        </p>
      ) : (
        <div className="mt-8 space-y-14">
          {shown.map((cat) => (
            <section key={cat.slug} id={`category-${cat.slug}`} aria-labelledby={`category-${cat.slug}-title`} className="scroll-mt-28">
              <h2 id={`category-${cat.slug}-title`} className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">
                {cat.name}
              </h2>
              <ul className="mt-6 grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                {cat.courses.map((course) => (
                  <li key={course.slug}>
                    <CourseCard course={course} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
