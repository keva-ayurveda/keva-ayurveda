import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { CourseAccess } from "@/components/yoga/course-access";
import { YogaHero } from "@/components/yoga/yoga-hero";
import { accessIcons } from "@/components/yoga/yoga-icons";
import { courseAccessSteps } from "@/content/yoga";
import { consultNote, yogaCourseDetails } from "@/content/yoga-course-details";
import { site } from "@/content/site";
import { serializeJsonLd } from "@/lib/blog-seo";
import { getYogaCourse, getYogaEnabled, getYogaPaymentsEnabled, yogaParams } from "@/lib/yoga";
import { formatYogaPrice } from "@/lib/yoga-format";
import { courseDescription, courseJsonLd } from "@/lib/yoga-seo";

/*
 * /yoga/courses/<slug>. Prerendered for every visible course; one added later renders on first visit
 * and is then cached (tags `yoga` and `yoga:<slug>`). Flag off, unknown or hidden slug: 404.
 * Laid out like a treatment page: banner with the facts, then the description and how access works on the left and
 * the enrol panel on the right (below on phones). The price is information; the Enrol button and the enrolled view are
 * client-side (CourseAccess), so nothing customer-specific is rendered or cached here.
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

const H2 = "font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl";
const SECTION = "mt-8 sm:mt-12 border-t border-forest-900/15 pt-12";

export default async function YogaCoursePage({ params }: PageProps<"/yoga/courses/[slug]">) {
  const { slug } = await params;
  if (!(await getYogaEnabled())) notFound();
  // the course and the payments flag are independent reads, so neither waits for the other
  const [course, paymentsOn] = await Promise.all([getYogaCourse(slug), getYogaPaymentsEnabled()]);
  if (!course) notFound();

  const soon = course.status === "coming_soon";
  const price = course.enrollable && course.price ? formatYogaPrice(course.price) : null;
  const description = course.description?.trim() || courseDescription(course, site.name);
  const coursesPath = `${site.yogaPath}/courses`;
  const details = yogaCourseDetails(course.slug);

  const facts = [
    course.lengthDays ? { label: "Length", value: `${course.lengthDays} days` } : null,
    price ? { label: "Price", value: `${price} per month` } : soon ? { label: "Price", value: "Coming soon" } : null,
    { label: "Delivered by", value: site.yogaProvider.name },
  ].filter((f): f is { label: string; value: string } => f !== null);

  return (
    <>
      <JsonLd data={serializeJsonLd(courseJsonLd(course, site, description, paymentsOn))} />

      <YogaHero
        eyebrow="Yoga therapy course"
        title={course.title}
        intro={details?.tagline ?? course.subtitle}
        image="/images/store/yoga-hero.webp"
        breadcrumbs={[
          { name: "Home", href: "/" },
          { name: "Yoga", href: site.yogaPath },
          { name: "Courses", href: coursesPath },
          { name: course.title, href: `${coursesPath}/${course.slug}` },
        ]}
        facts={facts}
      >
        {price && paymentsOn && <CtaLink href="#enrol">Enrol in this course</CtaLink>}
      </YogaHero>

      <Container className="grid gap-8 sm:gap-12 py-9 sm:py-16 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-14">
        <div className="min-w-0">
          <section aria-labelledby="about-title">
            <h2 id="about-title" className={H2}>
              {details?.about ? `What is ${course.title}?` : "About this course"}
            </h2>
            <p className="mt-5 text-base leading-relaxed text-forest-900/85 sm:text-lg">{details?.about ?? description}</p>
          </section>

          {details && details.forYou.length > 0 && (
            <section aria-labelledby="for-you-title" className={SECTION}>
              <h2 id="for-you-title" className={H2}>
                This course is for you if…
              </h2>
              <ul className="mt-7 space-y-4">
                {details.forYou.map((line) => (
                  <li key={line} className="flex gap-4 text-base leading-relaxed text-forest-900/90 sm:text-lg">
                    <span aria-hidden className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                      <Check className="size-3.5" strokeWidth={2.2} />
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {details && details.consultFirst.length > 0 && (
            <section aria-labelledby="consult-title" className={SECTION}>
              <div className="rounded-3xl border border-forest-900/15 bg-white/70 p-6 sm:p-8">
                <h2 id="consult-title" className={H2}>
                  Please consult your doctor first if…
                </h2>
                <ul className="mt-6 space-y-3">
                  {details.consultFirst.map((line) => (
                    <li key={line} className="flex gap-4 text-base leading-relaxed text-forest-900/90">
                      <span aria-hidden className="mt-2.5 size-2 shrink-0 rounded-full bg-gold-500" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-6 border-t border-forest-900/15 pt-5 text-[0.9375rem] leading-relaxed text-ink-soft">{consultNote}</p>
              </div>
            </section>
          )}

          {details && details.whatYouGet.length > 0 && (
            <section aria-labelledby="get-title" className={SECTION}>
              <h2 id="get-title" className={H2}>
                What you get
              </h2>
              <ul className="mt-7 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {details.whatYouGet.map((line) => (
                  <li key={line} className="flex gap-4 text-base leading-relaxed text-forest-900/90">
                    <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                      <Check className="size-3.5" strokeWidth={2.2} />
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="how-access-title" className={SECTION}>
            <h2 id="how-access-title" className={H2}>
              How access works
            </h2>
            <ol className="mt-8 space-y-6">
              {courseAccessSteps.map((line, i) => (
                <li key={line} className="flex items-center gap-5">
                  <TreatmentIcon icon={accessIcons[i]} plain />
                  <p className="text-base leading-relaxed text-forest-900/90 sm:text-lg">{line}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside id="enrol" aria-labelledby="enrol-title" className="scroll-mt-28 lg:sticky lg:top-24 lg:scroll-mt-36">
          <div className="rounded-3xl bg-white p-6 shadow-soft ring-1 ring-forest-900/5 sm:p-8">
            {price ? (
              <>
                <h2 id="enrol-title" className="text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
                  Price
                </h2>
                <p className="mt-2 font-display text-4xl font-semibold text-forest-900">
                  {price}
                  <span className="font-sans text-base font-normal text-ink-soft"> per month</span>
                </p>
                <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-soft">
                  Each payment gives a month of access; you can pay for more months at once, and renew when you want
                  to continue. It is delivered by {site.yogaProvider.name}.
                </p>
              </>
            ) : (
              <>
                <h2 id="enrol-title" className="font-display text-2xl font-semibold leading-tight text-forest-900">
                  {soon ? "Coming soon" : "Enrolment opens soon"}
                </h2>
                <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-soft">This course is not open for enrolment yet.</p>
                <CtaLink href={coursesPath} variant="outline" arrow={false} className="mt-5 w-full">
                  See other courses
                </CtaLink>
              </>
            )}
            <CourseAccess course={course} paymentsOn={paymentsOn} />
          </div>
        </aside>
      </Container>

    </>
  );
}
