import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/container";
import { LessonPlayer } from "@/components/yoga/lesson-player";
import { site } from "@/content/site";
import { getYogaEnabled } from "@/lib/yoga";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";

/*
 * /yoga/courses/<slug>/day/<n>. Private: not indexed, not in the sitemap, and nothing about the learner is
 * rendered here. The lesson is fetched in the browser with the learner's token (see LessonPlayer).
 */
export const metadata: Metadata = {
  title: "Lesson",
  robots: { index: false, follow: false },
};

/* The slug and day are request data: read them inside Suspense, so the shell is still prerendered. */
export default function YogaLessonPage({ params }: PageProps<"/yoga/courses/[slug]/day/[day]">) {
  return (
    <Suspense
      fallback={
        <Container className="max-w-4xl pb-20 pt-8 sm:pt-12">
          <div aria-hidden className="aspect-video w-full rounded-3xl bg-forest-900/10 motion-safe:animate-pulse" />
        </Container>
      }
    >
      <Lesson params={params} />
    </Suspense>
  );
}

async function Lesson({ params }: Pick<PageProps<"/yoga/courses/[slug]/day/[day]">, "params">) {
  const { slug, day } = await params;
  if (!(await getYogaEnabled())) notFound();
  const n = Number(day);
  if (!/^\d{1,3}$/.test(day) || n < 1) notFound();

  return (
    <section aria-labelledby="lesson-title" className="pb-20 pt-8 sm:pt-12">
      <Container className="max-w-4xl">
        <Breadcrumbs
          className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
          items={[
            { name: "Home", href: "/" },
            { name: "Yoga", href: site.yogaPath },
            { name: "Course", href: `${site.yogaPath}/courses/${slug}` },
            { name: `Day ${n}`, href: `${site.yogaPath}/courses/${slug}/day/${n}` },
          ]}
        />
        <h1 id="lesson-title" className="mt-6 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
          Day {n}
        </h1>
        <div className="mt-6">
          <LessonPlayer slug={slug} day={n} />
        </div>
      </Container>
    </section>
  );
}
