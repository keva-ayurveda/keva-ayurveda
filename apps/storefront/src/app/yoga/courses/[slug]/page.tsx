import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { Badge } from "@/components/ui/badge";
import { CourseAccess } from "@/components/yoga/course-progress";
import { Container } from "@/components/ui/container";
import { site } from "@/content/site";
import { serializeJsonLd } from "@/lib/blog-seo";
import { getYogaCourse, getYogaEnabled, getYogaPaymentsEnabled, yogaParams } from "@/lib/yoga";
import { accessPhrase, formatYogaPrice } from "@/lib/yoga-format";
import { courseDescription, courseJsonLd } from "@/lib/yoga-seo";

/*
 * /yoga/courses/<slug>. Prerendered for every visible course; one added later renders on first visit
 * and is then cached (tags `yoga` and `yoga:<slug>`). Flag off, unknown or hidden slug: 404.
 * Prices below are information; the Enrol button and the enrolled view are client-side (CourseAccess), so
 * nothing customer-specific is rendered or cached here.
 */
export async function generateStaticParams() {
  return yogaParams();
}

export async function generateMetadata({ params }: PageProps<"/yoga/courses/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const course = (await getYogaEnabled()) ? await getYogaCourse(slug) : null;
  if (!course) return { robots: { index: false, follow: false } };
  const path = `${site.yogaPath}/courses/${course.slug}`;
  const title = course.subtitle ? `${course.title}: ${course.subtitle}` : course.title;
  const description = course.description?.trim() || courseDescription(course, site.name);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", title: `${title} | ${site.name}`, description, url: path, siteName: site.name },
  };
}

export default async function YogaCoursePage({ params }: PageProps<"/yoga/courses/[slug]">) {
  const { slug } = await params;
  if (!(await getYogaEnabled())) notFound();
  const course = await getYogaCourse(slug);
  if (!course) notFound();

  const paymentsOn = await getYogaPaymentsEnabled();
  const soon = course.status === "coming_soon";
  const description = course.description?.trim() || courseDescription(course, site.name);

  return (
    <>
      <JsonLd data={serializeJsonLd(courseJsonLd(course, site, description))} />

      <article>
        <Container className="max-w-4xl pb-16 pt-8 sm:pb-24 sm:pt-12">
          <Breadcrumbs
            className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
            items={[
              { name: "Home", href: "/" },
              { name: "Yoga", href: site.yogaPath },
              { name: "Courses", href: `${site.yogaPath}/courses` },
              { name: course.title, href: `${site.yogaPath}/courses/${course.slug}` },
            ]}
          />

          <header className="mt-6 sm:mt-8">
            <h1 className="text-balance font-display text-4xl font-semibold leading-[1.1] text-forest-900 sm:text-5xl">{course.title}</h1>
            {course.subtitle && <p className="mt-3 text-xl font-medium text-ink-soft">{course.subtitle}</p>}
            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-ink-soft">
              {course.lengthDays ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays aria-hidden className="size-4" strokeWidth={1.75} />
                  {course.lengthDays} days
                </span>
              ) : null}
              {soon && (
                <Badge variant="outline" className="h-7 border-forest-900/40 bg-white px-3 text-sm text-forest-900">
                  Coming soon
                </Badge>
              )}
            </p>
            {course.description && <p className="mt-6 text-lg leading-relaxed text-forest-900/90">{course.description}</p>}
          </header>

          <CourseAccess slug={course.slug} enrollable={course.enrollable} paymentsOn={paymentsOn} priceOptions={course.priceOptions} />

          {course.enrollable && course.priceOptions.length > 0 && (
            <section aria-labelledby="prices-title" className="mt-12">
              <h2 id="prices-title" className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">
                Price options
              </h2>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                {course.priceOptions.map((o) => (
                  <li key={o.id} className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
                    <p className="text-sm font-medium text-ink-soft">{o.label}</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-forest-900">{formatYogaPrice(o.amount, o.accessDays)}</p>
                    <p className="mt-1 text-sm text-ink-soft">Access for {accessPhrase(o.accessDays)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {course.lessons.length > 0 && (
            <section aria-labelledby="days-title" className="mt-12">
              <h2 id="days-title" className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">
                What the course covers, day by day
              </h2>
              <ol className="mt-5 grid gap-x-8 sm:grid-cols-2">
                {course.lessons.map((l) => (
                  <li key={l.dayNumber} className="flex min-h-11 items-baseline justify-between gap-3 border-b border-forest-900/10 py-2.5 text-[15px]">
                    <span className="text-forest-900">
                      <span className="font-medium">Day {l.dayNumber}</span>
                      {l.title ? <span className="text-ink-soft">: {l.title}</span> : null}
                    </span>
                    {l.status === "coming_soon" && <span className="shrink-0 text-sm text-ink-soft">Coming soon</span>}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </Container>
      </article>
    </>
  );
}
