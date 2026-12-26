import { Flame, Mountain, Wind, type LucideIcon } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { onPhotoOutline, PhotoHero } from "@/components/pages/photo-hero";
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
      <PhotoHero id="body-analysis-title" title={bodyAnalysis.title} photo={bodyAnalysis.hero} position="object-[68%_50%]">
        <CtaLink href={`${bookingHref}?from=body-analysis`}>{bodyAnalysis.book}</CtaLink>
        <EnquiryButton href={whatsappHref(bodyAnalysis.whatsappMessage)} about={bodyAnalysis.enquiryAbout} variant="outline" className={onPhotoOutline}>
          {bodyAnalysis.enquire}
        </EnquiryButton>
      </PhotoHero>

      <Container className="py-8 sm:py-10 lg:py-14">
        <div className="max-w-4xl space-y-4">
          {bodyAnalysis.paragraphs.map((p) => (
            <p key={p} className="text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">
              {p}
            </p>
          ))}
        </div>

        <section aria-labelledby="body-analysis-doshas" className="mt-7 sm:mt-10 lg:mt-14">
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
