import Image from "next/image";
import { Phone } from "lucide-react";
import { onPhotoOutline } from "@/components/pages/photo-hero";
import { Accreditations } from "@/components/sections/home/accreditations";
import { TrustStats } from "@/components/sections/home/hero";
import { PlatformRatings } from "@/components/sections/home/reviews";
import { Specialities } from "@/components/sections/home/specialities";
import { VideoTestimonials } from "@/components/sections/home/video-testimonials";
import { DoctorsRow } from "@/components/doctors/doctors-row";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Icon } from "@/components/ui/icon";
import { WhyPoints } from "./why-points";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { reviewPlatforms, videoTestimonials } from "@/content/home";
import {
  integratedAbout,
  integratedCare,
  integratedFeatures,
  integratedGallery,
  integratedInsuranceNote,
  integratedSeals,
  integratedWhy,
} from "@/content/integrated-care";
import { founderDoctor, teamDoctors } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";

/**
 * Holistic Care (the original "Integrated Care" page). Its content is a mix of the home and About pages, so it is built from their sections:
 * the home page's figures bar, accreditation panel and testimonial band, the speciality pages' open icon grid, and the About page's intro cards,
 * icon tiles and lists. Only the banner is the page's own. It is also a Google Ads landing page, so the booking and
 * call buttons sit in the banner. The site footer's band closes the page.
 * Only the design is borrowed: the content is the original page's own (so the testimonials are its videos, not the home page's written reviews).
 * Mobile first. Copy lives in src/content/integrated-care.ts.
 */
export function IntegratedCarePage() {
  const p = integratedCare;
  const [mainPhoto] = integratedGallery;

  return (
    <>
      {/* banner: the treatment-room photo. Desktop: full bleed under a dark green wash on the left, where the heading sits. Phones: the photo on top, fading into the dark text block. */}
      <section className="relative isolate overflow-hidden bg-forest-950">
        <div className="absolute inset-x-0 top-0 -z-20 h-64 sm:h-80 lg:inset-0 lg:h-auto">
          <Image src={p.image} alt={p.imageAlt} fill priority sizes="100vw" className="object-cover object-[55%_50%] lg:object-center" />
        </div>
        <span aria-hidden className="absolute inset-x-0 top-0 -z-10 h-64 bg-gradient-to-b from-forest-950/10 via-forest-950/45 to-forest-950 sm:h-80 lg:hidden" />
        <span aria-hidden className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-forest-950/95 via-forest-950/70 via-40% to-forest-950/10 lg:block" />
        <Container className="grid gap-6 pb-20 pt-44 sm:pt-56 lg:min-h-[max(30rem,min(33.33vw,70svh))] lg:items-center lg:pb-28 lg:pt-20">
          <div className="flex max-w-xl flex-col gap-5">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sage">{p.eyebrow}</p>
            <h1 className="text-balance font-display text-[2.1rem] font-semibold leading-[1.08] sm:leading-[1.05] text-white sm:text-6xl lg:text-7xl">{p.title}</h1>
            <p className="text-base leading-relaxed text-white/90 sm:text-lg">{p.intro}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <CtaLink href={`${bookingHref}?from=integrated-care`}>Book an appointment</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false} className={onPhotoOutline}>
                <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
              </CtaLink>
            </div>
          </div>
        </Container>
      </section>

      {/* the home page's figures bar, straddling the banner's bottom edge */}
      <section aria-label="Keva Ayurveda in numbers" className="relative z-10 -mt-10 lg:-mt-12">
        <Container>
          <TrustStats />
        </Container>
      </section>

      {/* the original's lists grouped into six, as an open icon grid on a faded photo: a line icon, a title and one line, no discs behind the icons */}
      <section aria-labelledby="why-title" className="relative isolate -mt-12 overflow-clip pb-14 pt-24 sm:pb-20 sm:pt-32">
        <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" style={{ backgroundImage: `url('${p.whyImage}')` }} />
        <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/92" />
        <Container>
          <Reveal>
            <SectionTitle id="why-title">{integratedWhy.title}</SectionTitle>
          </Reveal>
          <WhyPoints points={integratedWhy.points} />
          <p className="mt-7 sm:mt-10 text-center text-sm text-ink-soft">{integratedInsuranceNote}</p>
        </Container>
      </section>

      {/* what the centre offers, on the home page's accreditation panel with the three registrations as seals: icon and name on one line */}
      <Accreditations id="offer-title" title="What Keva Ayurveda offers" badges={integratedSeals}>
        <ul className="mt-7 grid gap-3 sm:grid-cols-2 sm:gap-4">
          {integratedFeatures.map((f) => (
            <li key={f.title} className="flex items-center gap-3.5 rounded-2xl bg-white/[0.06] px-4 py-3.5 ring-1 ring-inset ring-white/10">
              <Icon name={f.icon} className="size-7 shrink-0 text-sage" />
              <span className="text-[0.9375rem] font-medium leading-snug text-white sm:text-base">{f.title}</span>
            </li>
          ))}
        </ul>
      </Accreditations>

      {/* about: a dark band with the main building's photo on the left, fading into the green, and a short text with a link to /about-us on the right */}
      <section aria-labelledby="about-title" className="relative isolate overflow-hidden bg-forest-950">
        <div className="relative h-56 sm:h-72 lg:absolute lg:inset-y-0 lg:left-0 lg:h-auto lg:w-1/2">
          <Image src={mainPhoto.src} alt={mainPhoto.alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover object-[50%_60%]" />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent via-forest-950/20 to-forest-950 lg:bg-gradient-to-r lg:via-forest-950/10 lg:via-55%" />
        </div>
        <Container className="grid lg:grid-cols-2">
          <Reveal className="pb-9 pt-6 sm:pb-14 lg:col-start-2 lg:py-20 lg:pl-12">
            <SectionTitle id="about-title" className="text-left text-white">{integratedAbout.title}</SectionTitle>
            <div className="mt-6 space-y-4">
              {integratedAbout.paragraphs.map((t) => (
                <p key={t.slice(0, 40)} className="text-base leading-relaxed text-white/85">{t}</p>
              ))}
            </div>
            <CtaLink href={integratedAbout.cta.href} className="mt-7">{integratedAbout.cta.label}</CtaLink>
          </Reveal>
        </Container>
      </section>

      {/* the home page's specialities (smaller cards, six to a row), then the doctors as the inner pages' small cards: the founder first, in one row that scrolls */}
      <Specialities compact />
      <section aria-labelledby="doctors-title" className="relative isolate overflow-hidden bg-white py-8 sm:py-14">
        <Container>
          <Reveal>
            <SectionTitle id="doctors-title">Our Doctors</SectionTitle>
          </Reveal>
          <div className="-mb-4 mt-4">
            <DoctorsRow doctors={[founderDoctor, ...teamDoctors]} compact />
          </div>
          <div className="mt-8 text-center">
            <CtaLink href="/doctors" variant="outline">View all doctors</CtaLink>
          </div>
        </Container>
      </section>

      {/* the original page's testimonials are its videos and the three ratings, with no written reviews: shown on the home page's testimonial band */}
      <section aria-labelledby="videos-title" className="bg-sage/25 pb-9 pt-8 sm:pb-16 sm:pt-10 lg:pb-20 lg:pt-12">
        <Container>
          <Reveal>
            <SectionTitle id="videos-title">What our patients say</SectionTitle>
            <PlatformRatings platforms={reviewPlatforms} className="mt-8" />
            <VideoTestimonials ids={videoTestimonials} />
          </Reveal>
        </Container>
      </section>
    </>
  );
}
