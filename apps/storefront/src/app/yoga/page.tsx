import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ShieldCheck } from "lucide-react";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { TreatmentCta, TreatmentIcon } from "@/components/treatments/treatment-parts";
import { FaqList } from "@/components/faq/faq-list";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { SectionTitle } from "@/components/ui/section-title";
import { YogaHero } from "@/components/yoga/yoga-hero";
import { categoryIcon, stepIcons } from "@/components/yoga/yoga-icons";
import { howItWorks, safety, therapist, yogaCta, yogaFaqs, yogaHub } from "@/content/yoga";
import { site } from "@/content/site";
import { serializeJsonLd } from "@/lib/blog-seo";
import { getYogaCatalog, getYogaEnabled } from "@/lib/yoga";
import { faqJsonLd } from "@/lib/yoga-seo";

/*
 * /yoga: the hub, laid out like the treatment and speciality pages: photo banner with facts, the concerns as icon
 * cards, the therapist, how it works, safety notes, questions and the closing consultation band. Bands alternate
 * ivory and sage. With the `yoga_courses` flag off every yoga page answers 404 (src/lib/yoga.ts).
 * The FAQ structured data is built from the same `yogaFaqs` the page prints, so the two cannot differ.
 */

export async function generateMetadata(): Promise<Metadata> {
  if (!(await getYogaEnabled())) return { robots: { index: false, follow: false } };
  return {
    title: yogaHub.metaTitle,
    description: yogaHub.metaDescription,
    alternates: { canonical: site.yogaPath },
    openGraph: {
      type: "website",
      title: `${yogaHub.metaTitle} | ${site.name}`,
      description: yogaHub.metaDescription,
      url: site.yogaPath,
      siteName: site.name,
    },
  };
}

/** The thin gold bar under a centred heading, as on the treatment pages. */
const Rule = () => <span aria-hidden className="mx-auto mt-4 block h-1 w-16 rounded-full bg-gold-500" />;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export default async function YogaHubPage() {
  if (!(await getYogaEnabled())) notFound();
  const catalog = await getYogaCatalog();
  if (!catalog) notFound();
  const categories = catalog.categories;
  const coursesPath = `${site.yogaPath}/courses`;

  return (
    <>
      <JsonLd data={serializeJsonLd(faqJsonLd(yogaFaqs))} />

      <YogaHero
        eyebrow={yogaHub.eyebrow}
        title={yogaHub.title}
        intro={yogaHub.intro}
        image="/images/store/yoga-hero.webp"
        breadcrumbs={[
          { name: "Home", href: "/" },
          { name: "Yoga", href: site.yogaPath },
        ]}
      >
        <CtaLink href={coursesPath}>Browse courses</CtaLink>
      </YogaHero>

      {categories.length > 0 && (
        <section aria-labelledby="concerns-title" className="py-14 sm:py-16">
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
              <h2 id="concerns-title" className="font-display text-3xl font-semibold leading-tight tracking-tight text-forest-900 sm:text-4xl">
                What are you working on?
              </h2>
              <Link href={coursesPath} className="inline-flex min-h-11 cursor-pointer items-center text-base font-semibold text-gold-700 underline-offset-4 hover:underline">
                See all courses
              </Link>
            </div>
            <ul className="mt-8 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:mt-10 sm:grid-cols-3 sm:gap-4">
              {categories.map((cat) => (
                <li key={cat.slug} className="flex">
                  <Link
                    href={`${coursesPath}#category-${cat.slug}`}
                    className="group flex w-full cursor-pointer items-center gap-4 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-forest-900/5 transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-lift motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5"
                  >
                    <TreatmentIcon icon={categoryIcon(cat.slug)} plain />
                    <span className="min-w-0">
                      <span className="block font-display text-base font-semibold leading-snug text-forest-900 group-hover:text-gold-700 sm:text-lg">{cat.name}</span>
                      <span className="mt-0.5 block text-sm text-ink-soft">
                        {cat.courses.length} {plural(cat.courses.length, "course", "courses")}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {/* light band: the portrait framed in white over a soft green block, as tall as the text beside it */}
      <section aria-labelledby="therapist-title" className="bg-sage/25 py-16 sm:py-20">
        <Container className="grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:items-stretch lg:gap-16">
          {therapist.photo && (
            <div className="relative mx-auto aspect-[4/5] w-full max-w-xs sm:max-w-sm lg:mx-0 lg:aspect-auto lg:h-full lg:max-w-none">
              <span aria-hidden className="absolute -bottom-4 -left-4 right-10 top-10 rounded-[2rem] bg-sage/60" />
              <div className="absolute inset-0 overflow-hidden rounded-[2rem] bg-[#eaf0fb] shadow-lift ring-4 ring-white">
                <Image
                  src={therapist.photo}
                  alt={therapist.photoAlt}
                  fill
                  sizes="(min-width: 1024px) 34vw, (min-width: 640px) 384px, 320px"
                  className="object-cover object-[50%_15%]"
                />
              </div>
              <p className="absolute -right-3 bottom-6 rounded-2xl bg-white px-4 py-3 shadow-lift sm:-right-5">
                <span className="block font-display text-2xl font-semibold leading-none text-forest-900">{therapist.badge.value}</span>
                <span className="mt-1 block text-sm text-ink-soft">{therapist.badge.label}</span>
              </p>
            </div>
          )}
          <div>
            <h2 id="therapist-title" className="font-display text-4xl font-semibold leading-tight tracking-tight text-forest-900 sm:text-5xl">
              {therapist.name}
            </h2>
            <p className="mt-1.5 text-lg font-medium text-ink-soft">{therapist.role}</p>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-forest-900/90">{therapist.summary}</p>
            <div className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">
              {therapist.groups.map((group) => (
                <div key={group.title}>
                  <h3 className="border-b border-forest-900/25 pb-4 text-base font-semibold text-gold-700">{group.title}</h3>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item} className="border-b border-forest-900/15 py-4 text-[15px] leading-relaxed text-forest-900">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </section>

      {/* the photo stays put while the page scrolls over it (a simple parallax); it scrolls normally for reduced motion */}
      <section
        id="how-it-works"
        aria-labelledby="how-title"
        className="relative bg-[url('/images/store/yoga-parallax.webp')] bg-cover bg-fixed bg-center py-14 motion-reduce:bg-scroll sm:py-20"
      >
        <div aria-hidden className="absolute inset-0 bg-ivory/80" />
        <Container className="relative">
          <SectionTitle id="how-title">
            How it works
          </SectionTitle>
          <Rule />
          <ol className="mt-10 grid gap-4 sm:mt-12 sm:grid-cols-2 lg:grid-cols-4">
            {howItWorks.map((step, i) => (
              <li key={step.title} className="rounded-2xl bg-white/90 p-5 shadow-soft ring-1 ring-forest-900/5 sm:p-6">
                <div className="flex items-center gap-3">
                  <TreatmentIcon icon={stepIcons[i]} plain />
                  <span aria-hidden className="font-display text-sm font-semibold uppercase tracking-[0.18em] text-gold-700">
                    Step {i + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-semibold leading-snug text-forest-900">
                  <span className="sr-only">Step {i + 1}: </span>
                  {step.title}
                </h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex justify-center">
            <CtaLink href={coursesPath}>See all courses</CtaLink>
          </div>
        </Container>
      </section>

      <section aria-labelledby="safety-title" className="bg-sage/25 py-14 sm:py-20">
        <Container>
          <div className="grid overflow-hidden rounded-3xl bg-white shadow-soft ring-1 ring-forest-900/5 lg:grid-cols-2">
            <div className="relative aspect-[3/2] lg:aspect-auto lg:min-h-[30rem]">
              <Image
                src="/images/store/yoga-safety.webp"
                alt={safety.photoAlt}
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
                className="object-cover object-[32%_50%]"
              />
            </div>
            <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-14">
              <TreatmentIcon icon={ShieldCheck} plain />
              <h2 id="safety-title" className="mt-5 font-display text-3xl font-semibold leading-tight tracking-tight text-forest-900 sm:text-4xl">
                {safety.title}
              </h2>
              <span aria-hidden className="mt-4 block h-1 w-16 rounded-full bg-gold-500" />
              <ul className="mt-6 text-base leading-relaxed text-forest-900 sm:text-lg">
                {safety.lines.map((s) => (
                  <li key={s} className="flex items-start gap-4 border-b border-forest-900/10 py-4 last:border-b-0 last:pb-0">
                    <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-sage-100 text-gold-700">
                      <Check className="size-4" strokeWidth={2.5} />
                    </span>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Container>
      </section>

      <section aria-labelledby="faq-title" className="py-14 sm:py-20">
        <Container className="max-w-3xl">
          <SectionTitle id="faq-title">FAQ&apos;s</SectionTitle>
          <FaqList faqs={yogaFaqs.map((f) => ({ q: f.q, a: [f.a] }))} name="yoga-faq" className="mt-10" />
        </Container>
      </section>

      <TreatmentCta title={yogaCta.title} text={yogaCta.text} />
    </>
  );
}
