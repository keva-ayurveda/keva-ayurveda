import { ShieldAlert } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { onPhotoOutline, PhotoHero } from "@/components/pages/photo-hero";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { medicinesPage } from "@/content/medicines";
import { bookingHref, whatsappHref } from "@/content/site";
import { MedicineFinder } from "./medicine-finder";

/*
 * The Ayurveda medicines page: the photo banner with the two buttons (as on the other pages moved from the old site),
 * the live page's introduction and its prescription warning, then every medicine by form, and the live page's
 * disclaimer (no buttons there: the site footer carries the call to action). Server-rendered apart from the
 * open/close of the forms.
 */
export function MedicinesPage() {
  return (
    <>
      <PhotoHero id="medicines-title" title={medicinesPage.title} photo={medicinesPage.hero} position="object-[70%_50%]">
        <CtaLink href={`${bookingHref}?from=ayurveda-medicines`}>{medicinesPage.book}</CtaLink>
        <EnquiryButton href={whatsappHref(medicinesPage.whatsappMessage)} about={medicinesPage.enquiryAbout} variant="outline" className={onPhotoOutline}>
          {medicinesPage.enquire}
        </EnquiryButton>
      </PhotoHero>

      <Container className="py-8 sm:py-10 lg:py-14">
        <div>
          <p className="text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">{medicinesPage.intro}</p>
          <p className="mt-5 flex gap-3 text-[0.9375rem] font-medium leading-relaxed text-forest-900">
            <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-700" />
            {medicinesPage.prescriptionNote}
          </p>
        </div>

        <div className="mt-7 sm:mt-10 lg:mt-14">
          <MedicineFinder />
        </div>

        <section aria-labelledby="medicines-disclaimer" className="mt-9 sm:mt-14 rounded-3xl bg-forest-950 p-6 text-white sm:p-8 lg:mt-20 lg:p-10">
          <h2 id="medicines-disclaimer" className="font-display text-2xl font-semibold sm:text-3xl">
            {medicinesPage.disclaimerHeading}
          </h2>
          <p className="mt-3 text-pretty leading-relaxed text-white/85">{medicinesPage.disclaimer}</p>
        </section>
      </Container>
    </>
  );
}
