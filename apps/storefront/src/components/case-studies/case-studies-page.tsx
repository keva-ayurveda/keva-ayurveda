import { ChevronDown } from "lucide-react";
import { PostBody } from "@/components/blog/post-body";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { onPhotoOutline, PhotoHero } from "@/components/pages/photo-hero";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { caseStudiesPage } from "@/content/case-studies";
import { caseStudies } from "@/content/case-studies-data";
import { bookingHref, whatsappHref } from "@/content/site";

/*
 * The case studies page: a photo banner with the title and the two buttons, then the twelve reports, each a card that opens to show
 * the full report (the first is open, as on the live page). The cards are plain <details>, so every report is in
 * the page's HTML and the page needs no script. Each card's id is its anchor (#case-study-3). Server-rendered.
 */
export function CaseStudiesPage() {
  return (
    <>
      <PhotoHero id="case-studies-title" title={caseStudiesPage.title} photo={caseStudiesPage.hero} position="object-[60%_50%]">
        <CtaLink href={`${bookingHref}?from=case-studies`}>{caseStudiesPage.book}</CtaLink>
        <EnquiryButton
          href={whatsappHref(caseStudiesPage.whatsappMessage)}
          about={caseStudiesPage.enquiryAbout}
          variant="outline"
          className={onPhotoOutline}
        >
          {caseStudiesPage.enquire}
        </EnquiryButton>
      </PhotoHero>

      <Container className="py-8 sm:py-10 lg:py-14">
        <ol className="space-y-4 lg:space-y-5">
          {caseStudies.map((study) => (
            <li key={study.id}>
              <details
                id={study.id}
                open={study.number === 1}
                className="group scroll-mt-28 rounded-xl border border-forest-900/10 bg-ivory shadow-soft"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-start gap-4 rounded-xl p-6 outline-none transition-colors duration-200 hover:bg-sage/15 focus-visible:ring-2 focus-visible:ring-gold-700 sm:p-8 [&::-webkit-details-marker]:hidden">
                  <span className="flex-1">
                    <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">
                      {caseStudiesPage.label} {study.number}
                    </span>
                    <h2 className="mt-2 text-pretty font-display text-xl font-semibold leading-snug text-forest-900 sm:text-2xl">
                      {study.title}
                    </h2>
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="mt-1 size-6 shrink-0 text-forest-900/70 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                  />
                </summary>
                <div className="border-t border-forest-900/10 px-6 pb-8 pt-6 sm:px-8">
                  <PostBody html={study.html} className="text-base leading-relaxed sm:text-[1.0625rem] sm:leading-relaxed [&_img]:rounded-lg [&_table]:rounded-lg" />
                </div>
              </details>
            </li>
          ))}
        </ol>
      </Container>
    </>
  );
}
