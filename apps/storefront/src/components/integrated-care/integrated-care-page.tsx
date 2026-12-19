import Image from "next/image";
import Link from "next/link";
import { Check, Phone, ShieldCheck } from "lucide-react";
import { ExploreLists, WhyTiles } from "@/components/sections/home/about";
import { Accreditations } from "@/components/sections/home/accreditations";
import { BookConsultationCard } from "@/components/consultation/book-consultation-card";
import { TrustStats } from "@/components/sections/home/hero";
import { PlatformRatings } from "@/components/sections/home/reviews";
import { VideoTestimonials } from "@/components/sections/home/video-testimonials";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { aboutPage } from "@/content/home";
import {
  integratedAbout,
  integratedCare,
  integratedFeatures,
  integratedGallery,
  integratedHighlights,
  integratedInsuranceNote,
  integratedLists,
  integratedSeals,
  integratedWhy,
} from "@/content/integrated-care";
import { bookingHref, site, tel } from "@/content/site";

/**
 * Holistic Care (the original "Integrated Care" page). Its content is a mix of the home and About pages, so it is built from their sections:
 * the home page's figures bar, accreditation panel and testimonial band, and the About page's intro cards, icon tiles and lists. Only the banner
 * with the booking form and the centre's photos are the page's own. The site footer's band closes the page.
 * Only the design is borrowed: the content is the original page's own (so the testimonials are its videos, not the home page's written reviews).
 * Mobile first. Copy lives in src/content/integrated-care.ts.
 */
export function IntegratedCarePage() {
  const p = integratedCare;
  const [mainPhoto, ...photos] = integratedGallery;

  return (
    <>
      {/* banner: photo with the title on the left and the booking card on the right (desktop); the card sits below on phones */}
      <section className="relative isolate overflow-hidden bg-ivory lg:bg-forest-950">
        <div aria-hidden className="absolute inset-0 -z-20 overflow-hidden">
          <Image src={p.image} alt="" fill priority sizes="100vw" className="object-cover object-[60%_28%]" />
        </div>
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-ivory/20 via-ivory/90 to-ivory lg:hidden" />
        <span aria-hidden className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-forest-950/95 via-forest-950/75 via-50% to-forest-950/30 lg:block" />
        <Container className="grid gap-6 pb-20 pt-16 sm:pt-20 lg:min-h-[24rem] lg:grid-cols-[1fr_24rem] lg:items-center lg:gap-12 lg:pb-24 lg:pt-20">
          <div className="flex max-w-xl flex-col gap-5">
            <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-forest-900/70 lg:text-white/75">
              <Link href="/" className="hover:text-gold-700">Home</Link> <span aria-hidden>/</span>{" "}
              <span aria-current="page" className="text-forest-900 lg:text-white">{p.title}</span>
            </nav>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold-700 lg:text-sage">{p.eyebrow}</p>
            <h1 className="text-balance font-display text-[2.4rem] font-semibold leading-[1.05] text-forest-950 sm:text-6xl lg:text-white">{p.title}</h1>
            <p className="text-base leading-relaxed text-ink-soft sm:text-lg lg:text-white/90">{p.intro}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <CtaLink href={`${bookingHref}?from=integrated-care`}>Book an appointment</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false} className="lg:border-white/40 lg:text-white lg:hover:bg-white lg:hover:text-forest-950">
                <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
              </CtaLink>
            </div>
          </div>
          <div className="hidden lg:block">
            <BookConsultationCard variant="glass" from="integrated-care" />
          </div>
        </Container>
      </section>

      {/* the home page's figures bar, straddling the banner's bottom edge on desktop */}
      <section aria-label="Keva Ayurveda in numbers" className="relative z-10 -mt-10 lg:-mt-12">
        <Container>
          <TrustStats />
        </Container>
      </section>

      {/* phones and tablets: the booking card below the banner */}
      <section className="pt-8 lg:hidden">
        <Container className="max-w-xl">
          <BookConsultationCard variant="solid" from="integrated-care" />
        </Container>
      </section>

      {/* what the centre offers: the About page's icon tiles, four in a row */}
      <WhyTiles id="offer-title" title="What Keva Ayurveda offers" items={integratedFeatures} wide hideTitle className="bg-transparent" />

      {/* about: the About page's intro, on a pinned photo of the main building */}
      <section aria-labelledby="about-title" className="relative isolate overflow-clip py-12 lg:py-16">
        <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" style={{ backgroundImage: `url('${mainPhoto.src}')` }} />
        <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/90" />
        <Container>
          <Reveal>
            <h2 id="about-title" className="max-w-3xl text-balance text-3xl text-forest-900 sm:text-5xl">{integratedAbout.title}</h2>
            <span aria-hidden className="mt-4 block h-0.5 w-20 bg-sage" />
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Keva Ayurveda at a glance">
              {integratedHighlights.map((h) => (
                <li key={h} className="rounded-full bg-sage px-4 py-1.5 text-sm font-medium text-forest-950">{h}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-ink-soft">{integratedInsuranceNote}</p>
          </Reveal>
          <div className="mt-8 grid gap-4 lg:grid-cols-2">
            <Reveal>
              <article className="h-full rounded-3xl bg-ivory/90 p-6 shadow-soft sm:p-8">
                <p className="leading-relaxed text-ink-soft">{integratedAbout.paragraphs[0]}</p>
              </article>
            </Reveal>
            <Reveal delay={120}>
              <article className="flex h-full gap-4 rounded-3xl bg-sage/50 p-6 sm:p-8">
                <ShieldCheck aria-hidden className="mt-1 size-8 shrink-0 text-forest-900" strokeWidth={1.4} />
                <p className="leading-relaxed text-forest-900">{integratedAbout.paragraphs[1]}</p>
              </article>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* the reasons, on the home page's accreditation panel with the three registrations as seals */}
      <Accreditations id="why-title" title={integratedWhy.title} badges={integratedSeals}>
        <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {integratedWhy.points.map((t) => (
            <li key={t} className={`flex items-start gap-3 text-[15px] leading-relaxed text-white/85 sm:text-base ${t.length > 60 ? "sm:col-span-2" : ""}`}>
              <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                <Check className="size-3.5" strokeWidth={2.5} />
              </span>
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-5 text-sm text-white/60">{integratedInsuranceNote}</p>
      </Accreditations>

      {/* the centre's photos: a strip that scrolls sideways on phones, a row of four on desktop */}
      <section aria-labelledby="explore-title" className="py-12 lg:py-16">
        <Container>
          <Reveal>
            <SectionTitle id="explore-title">Explore Keva Ayurveda</SectionTitle>
          </Reveal>
          <ul className="scrollbar-none -mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
            {photos.map((ph) => (
              <li key={ph.src} className="relative aspect-[4/3] w-[80%] shrink-0 snap-center overflow-hidden rounded-2xl shadow-soft ring-1 ring-forest-900/5 sm:w-auto">
                <Image src={ph.src} alt={ph.alt} fill sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 80vw" className="object-cover transition-transform duration-500 hover:scale-105 motion-reduce:transition-none motion-reduce:hover:scale-100" />
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* the About page's six reasons and its three lists of care (here with links to each page) */}
      <WhyTiles id="choose-title" title="Why Choose Keva Ayurveda" items={aboutPage.why} />
      <ExploreLists id="care-title" title="What We Treat" groups={integratedLists} />

      {/* the original page's testimonials are its videos and the three ratings, with no written reviews: shown on the home page's testimonial band */}
      <section aria-labelledby="videos-title" className="bg-sage/25 py-12 sm:py-16 lg:py-24">
        <Container>
          <Reveal>
            <SectionTitle id="videos-title">Testimonial Diaries</SectionTitle>
            <PlatformRatings className="mt-8" />
            <VideoTestimonials />
          </Reveal>
        </Container>
      </section>
    </>
  );
}
