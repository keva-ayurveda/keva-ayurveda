import { Award, HeartHandshake, HeartPulse, Smile } from "lucide-react";
import { Container } from "@/components/ui/container";
import { CountUp } from "@/components/ui/count-up";
import { heroSlides, trustStats } from "@/content/home";
import { BookSheet } from "./book-sheet";
import { HeroCarousel } from "./hero-carousel";

/** patients = care given, satisfaction = happy patients, conditions = health, awards = recognition */
const icons = { patients: HeartHandshake, satisfaction: Smile, conditions: HeartPulse, awards: Award } as const;

export function Hero() {
  return (
    <section aria-label="Welcome" className="relative flex flex-col bg-white">
      {/* lg:-mt-16: on desktop the banner starts behind the translucent navbar; on mobile the photo sits fully below it */}
      <div className="relative order-1 lg:-mt-16">
        <HeroCarousel slides={heroSlides} />
      </div>
      {/* Desktop: the trust stats straddle the bottom edge of the banner photo, sitting 1rem lower than centred (the photo ends 1.5rem above the banner bottom, so 50% - 1.5rem would centre it; 50% - 0.5rem puts a little more of the bar below the photo). Mobile / tablet: compact action row. On desktop the banner's own button leads to the booking page. */}
      <Container className="load-rise load-d1 order-2 pt-3 lg:hidden">
        <BookSheet />
      </Container>
      <Container className="load-rise load-d2 relative z-30 order-3 pb-4 pt-3 lg:absolute lg:inset-x-0 lg:bottom-0 lg:translate-y-[calc(50%-0.5rem)] lg:p-0 lg:px-10">
        <TrustStats />
      </Container>
    </section>
  );
}

/** The trust figures bar: one card on phones and tablets, a row of four on desktop. Also used on /best-ayurveda-hospital-in-india. */
export function TrustStats() {
  return (
    <>
      {/* phones and tablets: the lead figure (patients) large on the left, the other three as a tidy list on the right */}
      <MobileStats />
      {/* desktop: one row of four */}
      <dl className="hidden overflow-hidden rounded-2xl bg-forest-950 text-ivory shadow-[0_24px_48px_-20px_rgb(13_31_23/0.6)] ring-1 ring-white/10 lg:grid lg:grid-cols-4">
        {trustStats.map((s, i) => {
          const Icon = icons[s.icon];
          return (
            <div key={s.label} className={`flex items-center gap-3 border-white/10 px-4 py-5 xl:px-5 xl:py-7 ${i ? "border-l" : ""}`}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sage/15 text-sage ring-1 ring-sage/30 xl:size-11">
                <Icon aria-hidden className="size-[18px] xl:size-[21px]" strokeWidth={1.6} />
              </span>
              <div className="flex flex-col-reverse">
                <dt className="mt-1.5 text-[10px] font-medium uppercase leading-tight tracking-[0.08em] text-sage-100/75 xl:whitespace-nowrap xl:text-[11px] xl:tracking-[0.1em]">{s.label}</dt>
                <dd className="font-sans text-[1.5rem] font-semibold leading-none tracking-tight text-ivory tabular-nums xl:text-[1.8rem]">
                  <CountUp value={s.value} suffix={s.suffix} duration={1400} />
                </dd>
              </div>
            </div>
          );
        })}
      </dl>
    </>
  );
}

/**
 * The trust figures below desktop width: one card, the patient count as the hero figure on the left and the
 * other three as label / number rows on the right. About two thirds the height of a grid of four tiles.
 */
function MobileStats() {
  const [lead, ...rest] = trustStats;
  const LeadIcon = icons[lead.icon];
  return (
    <dl className="relative isolate grid grid-cols-[1fr_1.2fr] overflow-hidden rounded-2xl bg-forest-950 text-ivory shadow-[0_24px_48px_-20px_rgb(13_31_23/0.6)] ring-1 ring-white/10 lg:hidden">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(14rem_10rem_at_0%_0%,rgb(147_218_151/0.18),transparent_70%)]" />
      <div className="flex flex-col justify-center gap-2.5 px-5 py-5 sm:p-7">
        <span className="flex items-center gap-1.5 text-[11px] text-sage">
          <LeadIcon aria-hidden className="size-3.5" strokeWidth={1.8} />
          Trusted since 2011
        </span>
        <div className="flex flex-col-reverse">
          <dt className="mt-1 text-xs font-medium text-sage-100/80">{lead.label}</dt>
          <dd className="text-2xl font-semibold leading-none tracking-tight tabular-nums sm:text-4xl">
            <CountUp value={lead.value} suffix={lead.suffix} duration={1400} />
          </dd>
        </div>
      </div>
      <div className="flex flex-col justify-center divide-y divide-white/10 border-l border-white/10 px-5 py-2.5 sm:px-7 sm:py-3">
        {rest.map((s) => (
          <div key={s.label} className="flex items-baseline justify-between gap-3 py-2.5 sm:py-3">
            <dt className="text-[11px] leading-tight text-sage-100/75 sm:text-sm">{s.label}</dt>
            <dd className="shrink-0 text-sm font-semibold leading-none tabular-nums sm:text-lg">
              <CountUp value={s.value} suffix={s.suffix} duration={1400} />
            </dd>
          </div>
        ))}
      </div>
    </dl>
  );
}
