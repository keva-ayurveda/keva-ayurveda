"use client";

import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Search } from "lucide-react";
import type { YogaCatalogCategory, YogaCourseSummary } from "@store/storefront-kit";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { CourseCard } from "@/components/yoga/course-card";
import { useSearchTracked } from "@/lib/journey";
import { categoryIcon } from "@/components/yoga/yoga-icons";

const haystack = (c: YogaCourseSummary) =>
  [c.title, c.subtitle, c.description, c.keywords].filter(Boolean).join(" ").toLowerCase();

const HASH_PREFIX = "#category-";
const onHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

/** "7 live · 10 coming soon", leaving out a part that is zero. */
function counts(courses: YogaCourseSummary[]) {
  const soon = courses.filter((c) => c.status === "coming_soon").length;
  const live = courses.length - soon;
  return [live > 0 && `${live} live`, soon > 0 && `${soon} coming soon`].filter(Boolean).join("\u2002·\u2002");
}

/**
 * The catalogue with a search box, one folding section per concern. The first section starts open, or the one
 * named in the address (`#category-<slug>`, as linked from /yoga); while a search is typed every match is open.
 * Filters in the browser over title, subtitle, description and
 * keywords; the text stays in this component (never in the URL or an analytics event).
 */
export function CourseSearch({ categories }: { categories: YogaCatalogCategory[] }) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  // the concern named in the address, read without an effect; empty on the server and before hydration
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => "");
  const hashSlug = hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : "";
  // what the visitor opened by hand, kept only for the address it was chosen under
  const [chosen, setChosen] = useState<{ hash: string; open: string[] } | null>(null);

  useEffect(() => {
    if (hashSlug) document.getElementById(`category-${hashSlug}`)?.scrollIntoView({ block: "start" });
  }, [hashSlug]);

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
  useSearchTracked("yoga_course_search_used", query, total);
  const fallback = hashSlug ? [hashSlug] : categories[0] ? [categories[0].slug] : [];
  const open = terms.length > 0 ? shown.map((cat) => cat.slug) : chosen && chosen.hash === hash ? chosen.open : fallback;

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
            maxLength={100}
            className="h-12 rounded-full border-forest-900/25 bg-white pl-12 pr-5 text-base text-forest-900 placeholder:text-ink-soft focus-visible:border-gold-500 focus-visible:ring-gold-500 md:text-base"
          />
        </div>
        <p role="status" aria-live="polite" className="mt-2 min-h-6 text-sm text-ink-soft">
          {terms.length > 0 ? `${total} ${total === 1 ? "course" : "courses"} found` : ""}
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="mt-7 sm:mt-10 rounded-3xl border border-forest-900/10 bg-white/75 p-8 text-center text-ink-soft">
          No course matches that search. Try a shorter word, such as “back” or “sleep”.
        </p>
      ) : (
        <Accordion
          multiple
          value={open}
          onValueChange={(value) => setChosen({ hash, open: value as string[] })}
          className="mt-8 border-t border-forest-900/15"
        >
          {shown.map((cat) => {
            const live = cat.courses.filter((c) => c.status !== "coming_soon");
            const soon = cat.courses.filter((c) => c.status === "coming_soon");
            return (
              <AccordionItem key={cat.slug} value={cat.slug} id={`category-${cat.slug}`} className="scroll-mt-28 border-b border-forest-900/15 not-last:border-b">
                <AccordionTrigger className="min-h-20 cursor-pointer items-center gap-4 rounded-none py-5 hover:no-underline focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 **:data-[slot=accordion-trigger-icon]:size-6 **:data-[slot=accordion-trigger-icon]:text-forest-900 sm:gap-6 sm:py-7">
                  <TreatmentIcon icon={categoryIcon(cat.slug)} plain />
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1">
                    <span className="font-display text-3xl font-medium leading-tight tracking-tight text-gold-700 sm:text-4xl">{cat.name}</span>
                    <span className="font-sans text-base font-normal tracking-normal text-ink-soft">{counts(cat.courses)}</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="pb-8 sm:pl-[4.75rem] [&_a]:no-underline [&_p:not(:last-child)]:mb-0">
                  {live.length > 0 && (
                    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {live.map((course) => (
                        <li key={course.slug}>
                          <CourseCard course={course} categorySlug={cat.slug} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {/* not open yet: a plain row each, name and a "Coming soon" label, no link and no price */}
                  {soon.length > 0 && (
                    <ul className={live.length > 0 ? "mt-6 border-t border-forest-900/15" : "border-t border-forest-900/15"}>
                      {soon.map((course) => (
                        <li key={course.slug} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-forest-900/15 py-3.5">
                          <span className="font-display text-lg font-medium text-forest-900">{course.title}</span>
                          <span className="rounded-full bg-sage-100/70 px-3 py-1 text-sm text-forest-800">Coming soon</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      )}
    </div>
  );
}
