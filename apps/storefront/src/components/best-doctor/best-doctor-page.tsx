import Image from "next/image";
import { Check, Phone } from "lucide-react";
import { ConditionIcon } from "@/components/best-doctor/condition-icons";
import { ChatButton } from "@/components/chat/chat-button";
import { DoctorsRow } from "@/components/doctors/doctors-row";
import { WhyPoints } from "@/components/integrated-care/why-points";
import { onPhotoOutline } from "@/components/pages/photo-hero";
import { InsuranceBanner } from "@/components/sections/home/insurance-banner";
import { Accreditations } from "@/components/sections/home/accreditations";
import { TrustStats } from "@/components/sections/home/hero";
import { Medal, Reviews } from "@/components/sections/home/reviews";
import { VideoTestimonials } from "@/components/sections/home/video-testimonials";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { bestDoctor } from "@/content/best-doctor";
import { doctors, reviewPlatforms, videoTestimonials } from "@/content/home";
import { homeReviews } from "@/content/home-reviews";
import { integratedSeals } from "@/content/integrated-care";
import { bookingHref, site, tel } from "@/content/site";
import type { Doctor } from "@/types";

/*
 * "Best Ayurveda Doctor in Bangalore", a Google Ads landing page, so it is short and every part earns trust: a banner
 * with the ratings, three trust points and the booking buttons beside the doctors themselves; the figures bar; about
 * Keva with its three registrations as seals; the team in small cards; the conditions they treat; why Keva; and what
 * patients say. Each fact appears once: the registrations are in the seals and the patient count in the figures bar,
 * so the banner does not repeat them. It is built from the site's own sections; only the banner is its own. The site
 * footer's band closes the page. Mobile first. Copy lives in src/content/best-doctor.ts.
 */

const FROM = "best-doctor";

/** The doctors the live page presents, from the site's list (content/home.ts), in the live page's order. */
const featured: Doctor[] = bestDoctor.doctorNames.flatMap((name) => doctors.filter((d) => d.name === name));

/** The whole team for the row of small cards, those three first. */
const team: Doctor[] = [...featured, ...doctors.filter((d) => !featured.includes(d))];


export function BestDoctorPage() {
  const p = bestDoctor;
  const [lead, second, third] = featured;

  return (
    <>
      {/* banner: the trust points, ratings and buttons on the left; the doctors on the right (under the text on phones) */}
      <section aria-labelledby="best-doctor-title" className="relative isolate overflow-hidden bg-forest-950 bg-[linear-gradient(135deg,var(--color-forest-800),var(--color-forest-950)_70%)]">
        <span aria-hidden className="pointer-events-none absolute -right-40 bottom-0 -z-10 size-[44rem] rounded-full bg-[radial-gradient(circle,rgb(147_218_151/0.22),transparent_62%)]" />
        <Container className="grid gap-6 pt-10 sm:pt-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-8 lg:pt-16">
          <div className="lg:pb-24">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sage">{p.eyebrow}</p>
            <h1 id="best-doctor-title" className="mt-4 text-balance font-display text-[2.35rem] font-semibold leading-[1.06] text-white sm:text-5xl lg:text-6xl">
              {p.title}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">{p.intro}</p>

            <ul aria-label="Ratings" className="mt-6 flex flex-wrap gap-2">
              {reviewPlatforms.map((r) => (
                <li key={r.platform} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white ring-1 ring-inset ring-white/15">
                  <Medal className="h-5 w-auto shrink-0" />
                  <span className="font-semibold tabular-nums">{r.rating}</span>
                  <span className="text-white/75">on {r.platform}</span>
                </li>
              ))}
            </ul>

            <ul className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
              {p.points.map((pt) => (
                <li key={pt} className="flex items-center gap-2 text-[15px] leading-snug text-white">
                  <Check aria-hidden className="size-[18px] shrink-0 text-sage" strokeWidth={2.5} />
                  {pt}
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <CtaLink href={`${bookingHref}?from=${FROM}`}>{p.book}</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false} className={onPhotoOutline}>
                <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
              </CtaLink>
            </div>
            <p className="mt-4 text-xs text-white/65">{p.insuranceNote}</p>
          </div>

          {/* the three doctors, the founder in front; decorative here, each is named in the cards below */}
          <div aria-hidden className="relative mx-auto h-64 w-full max-w-md sm:h-80 lg:h-[30rem] lg:max-w-none">
            {second?.cutout && (
              <Image src={second.cutout} alt="" width={1122} height={1402} sizes="(min-width: 1024px) 22rem, 45vw" className="absolute -left-[6%] bottom-0 h-[88%] w-auto max-w-none" />
            )}
            {third?.cutout && (
              <Image src={third.cutout} alt="" width={1122} height={1402} sizes="(min-width: 1024px) 22rem, 45vw" className="absolute -right-[6%] bottom-0 h-[88%] w-auto max-w-none" />
            )}
            {lead?.cutout && (
              <Image src={lead.cutout} alt="" width={1122} height={1402} priority sizes="(min-width: 1024px) 26rem, 55vw" className="absolute bottom-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2" />
            )}
          </div>
        </Container>
      </section>

      {/* the home page's figures bar, straddling the banner's bottom edge */}
      <section aria-label="Keva Ayurveda in numbers" className="relative z-10 -mt-10 lg:-mt-12">
        <Container>
          <TrustStats />
        </Container>
      </section>

      {/* about Keva, on the home page's accreditation panel with the three registrations as seals */}
      <Accreditations id="about-title" title={p.about.title} badges={integratedSeals}>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">{p.about.text}</p>
        <CtaLink href={p.about.cta.href} className="mt-7">
          {p.about.cta.label}
        </CtaLink>
      </Accreditations>

      {/* the team in the site's small cards (the three the live page presents first); each links to the profile */}
      <section aria-labelledby="doctors-title" className="py-10 sm:py-14 lg:py-16">
        <Container>
          <Reveal>
            <SectionTitle id="doctors-title">{p.doctors.title}</SectionTitle>
          </Reveal>
          <div className="mt-6 sm:mt-8">
            <DoctorsRow doctors={team} compact />
          </div>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <CtaLink href={`${bookingHref}?from=${FROM}-doctors`}>{p.book}</CtaLink>
            <CtaLink href="/doctors" variant="outline">
              {p.doctors.all}
            </CtaLink>
          </div>
        </Container>
      </section>

      {/* insurance: the card the home page shows under its doctors */}
      <InsuranceBanner from={FROM} className="pb-10 sm:pb-14 lg:pb-16" />

      {/* the live page's "Consult Us for" list, sorted into six groups: one card each, with the conditions under its name */}
      <section aria-labelledby="conditions-title" className="bg-sage/25 py-12 sm:py-16 lg:py-20">
        <Container>
          <Reveal>
            <SectionTitle id="conditions-title">{p.conditions.title}</SectionTitle>
          </Reveal>
          <ul className="mt-8 grid gap-4 sm:mt-12 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {p.conditions.groups.map((g, i) => {
              return (
                <li key={g.title}>
                  <Reveal delay={i * 60} className="h-full">
                    <div className="h-full rounded-3xl border border-forest-900/10 bg-white/75 p-5 shadow-soft sm:p-6">
                      <div className="flex items-center gap-4">
                        <ConditionIcon name={g.icon} className="size-10 shrink-0 text-gold-700 sm:size-11" />
                        <h3 className="font-display text-lg font-semibold leading-tight text-forest-900 sm:text-xl">{g.title}</h3>
                      </div>
                      <ul className="mt-4 space-y-2.5 border-t border-forest-900/10 pt-4">
                        {g.items.map((item) => (
                          <li key={item} className="flex items-start gap-2.5 text-[15px] leading-snug text-forest-900 sm:text-base">
                            <Check aria-hidden className="mt-0.5 size-[18px] shrink-0 text-gold-700" strokeWidth={2.25} />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </Reveal>
                </li>
              );
            })}
          </ul>
          <div className="mt-9 flex flex-col items-center gap-4 text-center">
            <p className="max-w-xl text-base text-ink-soft">{p.conditions.askNote}</p>
<ChatButton variant="outline">{p.conditions.ask}</ChatButton>
          </div>
        </Container>
      </section>

      {/* why Keva: the Holistic Care page's open icon grid */}
      <section aria-labelledby="why-title" className="py-12 sm:py-16 lg:py-20">
        <Container>
          <Reveal>
            <SectionTitle id="why-title">{p.why.title}</SectionTitle>
          </Reveal>
          <WhyPoints points={p.why.points} />
          <p className="mt-10 text-center text-sm text-ink-soft">{p.insuranceNote}</p>
        </Container>
      </section>

      {/* patients: the written reviews by platform (with each platform's rating), then the videos */}
      <section aria-labelledby="reviews-title" className="bg-sage/25 pb-12 pt-10 sm:pb-16 sm:pt-14 lg:pb-20">
        <Container>
          <Reveal>
            <SectionTitle id="reviews-title">{p.reviews.title}</SectionTitle>
          </Reveal>
          <div className="mt-10">
            <Reveal>
              <Reviews platforms={homeReviews} />
              <div className="mt-4 flex justify-center sm:mt-5">
                <CtaLink href="/testimonials" variant="link" className="px-3">
                  {p.reviews.stories}
                </CtaLink>
              </div>
            </Reveal>
          </div>
          <div className="mt-12 sm:mt-16">
            <Reveal>
              <SectionTitle as="h3">{p.reviews.videos}</SectionTitle>
              <VideoTestimonials ids={videoTestimonials} />
            </Reveal>
          </div>
        </Container>
      </section>
    </>
  );
}
