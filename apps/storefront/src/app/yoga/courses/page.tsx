import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TreatmentCta } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CourseSearch } from "@/components/yoga/course-search";
import { YogaHero } from "@/components/yoga/yoga-hero";
import { yogaCourses, yogaCta, yogaHub } from "@/content/yoga";
import { site } from "@/content/site";
import { getYogaCatalog, getYogaEnabled } from "@/lib/yoga";

const PATH = `${site.yogaPath}/courses`;

export async function generateMetadata(): Promise<Metadata> {
  if (!(await getYogaEnabled())) return { robots: { index: false, follow: false } };
  return {
    title: yogaCourses.metaTitle,
    description: yogaCourses.metaDescription,
    alternates: { canonical: PATH },
    openGraph: { type: "website", title: `${yogaCourses.metaTitle} | ${site.name}`, description: yogaCourses.metaDescription, url: PATH, siteName: site.name },
  };
}

/** /yoga/courses: the banner of the disease list pages, then the search and the course cards grouped by concern. */
export default async function YogaCoursesPage() {
  if (!(await getYogaEnabled())) notFound();
  const catalog = await getYogaCatalog();
  // Null means the API itself says the module is off; an outage throws (see lib/yoga.ts) and keeps the last good page.
  if (!catalog) notFound();
  const categories = catalog.categories;

  return (
    <>
      <YogaHero
        eyebrow={yogaHub.eyebrow}
        title={yogaCourses.title}
        intro={yogaCourses.intro}
        image="/images/store/yoga-hero.webp"
        breadcrumbs={[
          { name: "Home", href: "/" },
          { name: "Yoga", href: site.yogaPath },
          { name: "Courses", href: PATH },
        ]}
      />

      <Container className="py-12 sm:py-16">
        {categories.length > 0 ? (
          <CourseSearch categories={categories} />
        ) : (
          <p className="rounded-3xl border border-forest-900/10 bg-white/75 p-8 text-center text-ink-soft">No courses are listed yet.</p>
        )}
      </Container>

      <TreatmentCta title={yogaCta.title} text={yogaCta.text} />
    </>
  );
}
