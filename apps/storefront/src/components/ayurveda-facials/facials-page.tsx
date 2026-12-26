import Image from "next/image";
import { Check, Phone } from "lucide-react";
import { FacialVideo } from "@/components/ayurveda-facials/facial-video";
import { PageHero } from "@/components/pages/page-hero";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { facials } from "@/content/ayurveda-facials";
import { bookingHref, site, tel } from "@/content/site";

/*
 * The facials page: the live page's opening beside its picture, the seven facials each with its picture, what it
 * does (the bullets) and its description, and the patient video. Each facial's id is the old details page's
 * anchor, so a link to /ayurveda-facials-details#<id> (redirected here) lands on that facial. Server-rendered;
 * only the video is a client component.
 */
export function FacialsPage() {
  return (
    <>
      <PageHero id="facials-title" title={facials.title} paragraphs={[facials.intro]} image={facials.image}>
        <CtaLink href={`${bookingHref}?from=ayurveda-facials`}>{facials.book}</CtaLink>
        <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false}>
          <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
        </CtaLink>
      </PageHero>

      <Container className="pb-9 sm:pb-12 lg:pb-16">
        <div className="mt-7 sm:mt-10 space-y-5 lg:mt-14 lg:space-y-6">
          {facials.list.map((facial) => (
            <section
              key={facial.id}
              id={facial.id}
              aria-labelledby={`${facial.id}-title`}
              className="scroll-mt-28 rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-8"
            >
              <div className="flex items-center gap-4">
                <Image src={facial.image} alt="" width={128} height={128} sizes="72px" className="size-[4.5rem] shrink-0 object-contain" />
                <h2 id={`${facial.id}-title`} className="font-display text-xl font-semibold leading-snug text-forest-900 sm:text-2xl">
                  {facial.name}
                </h2>
              </div>
              <div className="mt-5 grid gap-x-10 gap-y-4 lg:grid-cols-2">
                <p className="text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">{facial.detail}</p>
                <ul className="space-y-2.5">
                  {[...facial.points, ...(facial.detailPoints ?? [])].map((point) => (
                    <li key={point} className="flex items-start gap-3">
                      <Check aria-hidden className="mt-1 size-5 shrink-0 text-gold-700" />
                      <span className="text-pretty text-base leading-relaxed text-forest-900/85">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6">
                <CtaLink href={`${bookingHref}?from=ayurveda-facials`} variant="outline">
                  {facials.book}
                </CtaLink>
              </div>
            </section>
          ))}
        </div>

        <section aria-labelledby="facials-video" className="mx-auto mt-9 sm:mt-14 max-w-3xl lg:mt-20">
          <h2 id="facials-video" className="text-center font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
            {facials.video.heading}
          </h2>
          <div className="mt-6">
            <FacialVideo id={facials.video.youtubeId} title={facials.video.heading} />
          </div>
        </section>
      </Container>
    </>
  );
}
