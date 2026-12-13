import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { YOGA_CHALLENGE_LIVE, challengeTeaser, howItWorks, safety, therapist, yogaFaqs, yogaHub } from "@/content/yoga";
import { site } from "@/content/site";
import { serializeJsonLd } from "@/lib/blog-seo";
import { getYogaCatalog, getYogaEnabled } from "@/lib/yoga";
import { faqJsonLd } from "@/lib/yoga-seo";

/*
 * /yoga: the hub. With the `yoga_courses` flag off every yoga page answers 404 (src/lib/yoga.ts).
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

export default async function YogaHubPage() {
  if (!(await getYogaEnabled())) notFound();
  const catalog = await getYogaCatalog();
  if (!catalog) notFound();
  const categories = catalog.categories;

  return (
    <>
      <JsonLd data={serializeJsonLd(faqJsonLd(yogaFaqs))} />

      <section aria-labelledby="yoga-title" className="pt-12 sm:pt-16 lg:pt-20">
        <Container className="max-w-4xl">
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">{yogaHub.eyebrow}</p>
          <h1 id="yoga-title" className="text-balance font-display text-4xl font-semibold text-forest-900 sm:text-6xl">
            {yogaHub.title}
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">{yogaHub.intro}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <CtaLink href={`${site.yogaPath}/courses`}>Browse all courses</CtaLink>
            {YOGA_CHALLENGE_LIVE && (
              <CtaLink href={`${site.yogaPath}/challenge`} variant="outline">
                Try the free 21-day challenge
              </CtaLink>
            )}
          </div>
        </Container>
      </section>

      {categories.length > 0 && (
        <section aria-labelledby="concerns-title" className="py-14 sm:py-20">
          <Container>
            <h2 id="concerns-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
              What are you working on?
            </h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <li key={cat.slug}>
                  <Link
                    href={`${site.yogaPath}/courses#category-${cat.slug}`}
                    className="group flex min-h-20 items-center justify-between gap-4 rounded-3xl border border-forest-900/10 bg-white/75 px-6 py-4 shadow-soft transition-[translate,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-sage/60 hover:shadow-lift motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                  >
                    <span>
                      <span className="block font-display text-lg font-semibold text-forest-900 group-hover:text-gold-700">{cat.name}</span>
                      <span className="block text-sm text-ink-soft">
                        {cat.courses.length} {cat.courses.length === 1 ? "course" : "courses"}
                      </span>
                    </span>
                    <ArrowRight aria-hidden className="size-5 shrink-0 text-gold-700" strokeWidth={1.75} />
                  </Link>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      <section aria-labelledby="therapist-title" className="bg-sage/25 py-14 sm:py-20">
        <Container className="grid gap-10 lg:grid-cols-2">
          <div>
            <p className="mb-4 text-xs font-medium uppercase tracking-[0.22em] text-forest-900/70">Your therapist</p>
            <h2 id="therapist-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
              {therapist.name}
            </h2>
            <p className="mt-2 text-base font-medium text-ink-soft">{therapist.role}</p>
            <p className="mt-5 text-lg leading-relaxed text-forest-900/90">{therapist.summary}</p>
          </div>
          <ul className="space-y-3 self-center text-base text-forest-900">
            {therapist.facts.map((f) => (
              <li key={f} className="flex gap-3">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-gold-700" />
                {f}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section aria-labelledby="challenge-title" className="py-14 sm:py-20">
        <Container className="max-w-4xl">
          <div className="rounded-[1.75rem] border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-10">
            <p className="mb-4 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">{challengeTeaser.eyebrow}</p>
            <h2 id="challenge-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
              {challengeTeaser.title}
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">{challengeTeaser.body}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              {YOGA_CHALLENGE_LIVE && <CtaLink href={`${site.yogaPath}/challenge`}>{challengeTeaser.cta}</CtaLink>}
              <p className="text-sm text-ink-soft">{challengeTeaser.note}</p>
            </div>
          </div>
        </Container>
      </section>

      <section aria-labelledby="how-title" className="border-t border-forest-900/10 py-14 sm:py-20">
        <Container>
          <h2 id="how-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            How it works
          </h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {howItWorks.map((step, i) => (
              <li key={step.title} className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft">
                <span aria-hidden className="font-display text-3xl font-semibold text-gold-700">
                  {i + 1}
                </span>
                <h3 className="mt-2 font-display text-xl font-semibold text-forest-900">
                  <span className="sr-only">Step {i + 1}: </span>
                  {step.title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{step.text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section aria-labelledby="safety-title" className="bg-sage/25 py-14 sm:py-20">
        <Container className="max-w-4xl">
          <h2 id="safety-title" className="flex items-center gap-3 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            <ShieldCheck aria-hidden className="size-8 shrink-0 text-gold-700" strokeWidth={1.5} />
            Before you start
          </h2>
          <ul className="mt-6 space-y-3 text-base leading-relaxed text-forest-900 sm:text-lg">
            {safety.map((s) => (
              <li key={s} className="flex gap-3">
                <span aria-hidden className="mt-3 size-1.5 shrink-0 rounded-full bg-gold-700" />
                {s}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section aria-labelledby="faq-title" className="py-14 sm:py-20">
        <Container className="max-w-3xl">
          <h2 id="faq-title" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            Questions
          </h2>
          <Accordion className="mt-6">
            {yogaFaqs.map((f, i) => (
              <AccordionItem key={f.q} value={`faq-${i}`} className="border-b border-forest-900/15">
                <AccordionTrigger className="min-h-14 items-center gap-4 rounded-none py-4 font-display text-base font-medium text-forest-900 hover:no-underline sm:text-lg">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="text-base leading-relaxed text-ink-soft">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Container>
      </section>
    </>
  );
}
