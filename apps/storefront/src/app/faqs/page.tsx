import type { Metadata } from "next";
import Link from "next/link";
import { Check, MessageCircleQuestion, Phone } from "lucide-react";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { FaqList } from "@/components/faq/faq-list";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Associations } from "@/components/sections/home/associations";
import { Testimonials } from "@/components/sections/home/testimonials";
import { SectionTitle } from "@/components/ui/section-title";
import { faqAbout, faqExplore } from "@/content/faqPage";
import { faqs } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";
import { serializeJsonLd } from "@/lib/blog-seo";

const description = "Answers to common questions about Keva Ayurveda: treatments, doctors, Panchakarma, medicines and consultations.";

export const metadata: Metadata = {
  title: "FAQs",
  description,
  alternates: { canonical: "/faqs" },
};

const plain = (a: (typeof faqs)[number]["a"]) => a.map((b) => (Array.isArray(b) ? b.join("; ") : b)).join(" ");

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: plain(f.a) },
  })),
};

/* Every question on one page, one answer open at a time. Copy lives in src/content/home.ts (faqs). */
export default function FaqsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(faqJsonLd)} />
      <section aria-labelledby="faqs-about" className="pt-4 sm:pt-6">
        <Container>
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-950 hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-forest-900">FAQs</li>
            </ol>
          </nav>
          <div className="mt-3 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
            <div>
              <h1 className="sr-only">Frequently asked questions</h1>
              <h2 id="faqs-about" className="font-display text-3xl font-semibold text-forest-900 sm:text-4xl">About Keva Ayurveda</h2>
              <div className="mt-4 max-w-4xl space-y-3 text-base leading-relaxed text-ink-soft">
                {faqAbout.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </div>
            <aside className="rounded-3xl bg-sage-100 p-6 ">
              <MessageCircleQuestion aria-hidden className="size-9 text-forest-900" strokeWidth={1.5} />
              <h2 className="mt-4 font-display text-2xl font-semibold text-forest-900">Still have a question?</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-soft">Call us or book a visit and our team will help you. We are open {site.hours}.</p>
              <a
                href={tel(site.phone.consult)}
                className="mt-5 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border border-forest-900/25 bg-white px-5 text-sm font-semibold text-forest-900 transition-colors duration-200 hover:border-forest-900 hover:bg-forest-900 hover:text-ivory"
              >
                <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
              </a>
              <CtaLink href={`${bookingHref}?from=faqs`} className="mt-3 w-full">Book appointment</CtaLink>
            </aside>
          </div>
        </Container>
      </section>

      <section aria-labelledby="faqs-title" className="py-8 sm:py-14">
        <Container>
          <SectionTitle id="faqs-title">FAQ&apos;s</SectionTitle>
          <FaqList faqs={faqs} name="faqs" numbered className="mx-auto mt-8 max-w-3xl" />

        </Container>
      </section>

      <section aria-labelledby="faqs-explore" className="bg-sage-100/60 py-8 sm:py-14 lg:py-16">
        <Container>
          <SectionTitle id="faqs-explore">Explore Keva Ayurveda</SectionTitle>
          <ul className="mt-7 sm:mt-10 grid gap-5 lg:grid-cols-3">
            {faqExplore.map((card) => (
              <li key={card.title} className="rounded-3xl border border-forest-900/10 bg-white p-6">
                <h3 className="font-display text-xl font-semibold text-forest-900">{card.title}</h3>
                <ul className="mt-4 space-y-2 text-[0.9375rem] leading-relaxed text-ink-soft">
                  {card.items.map((item) => (
                    <li key={item} className="flex gap-3">
                      <Check aria-hidden className="mt-1 size-4 shrink-0 text-gold-700" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <Testimonials />
      <Associations />
    </>
  );
}
