import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { Container } from "@/components/ui/container";
import { CourseSearch } from "@/components/yoga/course-search";
import { yogaCourses } from "@/content/yoga";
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

export default async function YogaCoursesPage() {
  if (!(await getYogaEnabled())) notFound();
  const catalog = await getYogaCatalog();
  // Null means the API itself says the module is off; an outage throws (see lib/yoga.ts) and keeps the last good page.
  if (!catalog) notFound();
  const categories = catalog.categories;

  return (
    <Container className="pb-16 pt-8 sm:pb-24 sm:pt-12">
      <Breadcrumbs
        className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
        items={[
          { name: "Home", href: "/" },
          { name: "Yoga", href: site.yogaPath },
          { name: "Courses", href: PATH },
        ]}
      />
      <header className="mt-6 max-w-3xl sm:mt-8">
        <h1 className="text-balance font-display text-4xl font-semibold text-forest-900 sm:text-6xl">{yogaCourses.title}</h1>
        <p className="mt-5 text-lg leading-relaxed text-ink-soft">{yogaCourses.intro}</p>
      </header>
      <div className="mt-10">
        {categories.length > 0 ? (
          <CourseSearch categories={categories} />
        ) : (
          <p className="rounded-3xl border border-forest-900/10 bg-white/75 p-8 text-center text-ink-soft">
            No courses are listed yet.
          </p>
        )}
      </div>
    </Container>
  );
}
