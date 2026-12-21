import Image from "next/image";
import Link from "next/link";
import { Flame, Mountain, Wind, type LucideIcon } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bodyAnalysis } from "@/content/body-analysis";
import { bookingHref, whatsappHref } from "@/content/site";

/*
 * The body analysis page: a photo banner with the title and the two buttons (the same banner as the treatments
 * list), the live page's two paragraphs, and the three doshas they name as plain name tiles. No closing call to
 * action: the site footer carries one. Server-rendered.
 */

const icons: Record<(typeof bodyAnalysis.doshas)[number], LucideIcon> = { Vata: Wind, Pitta: Flame, Kapha: Mountain };

export function BodyAnalysisPage() {
  return (
    <>
      <section aria-labelledby="body-analysis-title" className="relative isolate overflow-hidden bg-forest-950">
        <Image src={bodyAnalysis.hero} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[68%_50%]" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/95 via-forest-950/80 to-forest-950/45" />
        <Container className="flex min-h-[20rem] flex-col pb-12 pt-4 sm:min-h-[24rem] sm:pb-16 sm:pt-6">
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/80">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-white">
                {bodyAnalysis.title}
              </li>
            </ol>
          </nav>
          <div className="mt-6 flex flex-1 flex-col justify-center">
            <h1 id="body-analysis-title" className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-6xl">
              {bodyAnalysis.title}
            </h1>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <CtaLink href={`${bookingHref}?from=body-analysis`}>{bodyAnalysis.book}</CtaLink>
              <EnquiryButton
                href={whatsappHref(bodyAnalysis.whatsappMessage)}
                about={bodyAnalysis.enquiryAbout}
                variant="outline"
                className="border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950"
              >
                {bodyAnalysis.enquire}
              </EnquiryButton>
            </div>
          </div>
        </Container>
      </section>

      <Container className="py-10 lg:py-14">
        <div className="max-w-4xl space-y-4">
          {bodyAnalysis.paragraphs.map((p) => (
            <p key={p} className="text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">
              {p}
            </p>
          ))}
        </div>

        <section aria-labelledby="body-analysis-doshas" className="mt-10 lg:mt-14">
          <h2 id="body-analysis-doshas" className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
            {bodyAnalysis.doshasHeading}
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3 sm:gap-5">
            {bodyAnalysis.doshas.map((name) => (
              <li key={name} className="flex items-center gap-4 rounded-2xl border border-forest-900/10 bg-white/75 p-5 shadow-soft">
                <TreatmentIcon icon={icons[name]} plain />
                <span className="font-display text-xl font-semibold text-forest-900">{name}</span>
              </li>
            ))}
          </ul>
        </section>
      </Container>
    </>
  );
}
