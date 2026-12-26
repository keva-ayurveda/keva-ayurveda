import { Reveal } from "@/components/ui/reveal";
import { Container } from "@/components/ui/container";
import { SectionTitle } from "@/components/ui/section-title";
import { FeatureBanner } from "@/components/ui/feature-banner";
import { doctorsBanner, specialities } from "@/content/home";
import { cn } from "@/lib/cn";
import { SpecialityGrid } from "./speciality-grid";

/**
 * "Our Specialities" — the 12 specialities as link cards (4 × 3 on desktop), weight management first.
 * They are shown here instead of in the navbar. Phones show six cards at first (see SpecialityGrid). Plain white backdrop,
 * no parallax photo, so it runs straight on from the hero. The "Talk to an Ayurveda doctor" banner closes the section: a
 * visitor who has just found their condition is offered a consultation next, on the same white backdrop.
 * `compact` (/best-ayurveda-hospital-in-india): smaller cards, six to a row on desktop, and less padding.
 */
export function Specialities({ compact = false }: { compact?: boolean }) {
  return (
    <section aria-labelledby="specialities-title" className={cn("relative isolate overflow-clip", compact ? "py-8 sm:py-12 lg:py-16" : "pb-8 sm:pb-10 pt-8 sm:pt-10 sm:py-16 lg:pb-24 lg:pt-24")}>
      {/* clean backdrop: white with a soft sage glow in the top-left and bottom-right corners only, so the photo cards carry
          the section. The hero ends in plain white at every width, so a white fade over the top 7rem keeps the top-left glow
          from starting at a hard edge and hero and section read as one surface with no band. */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(to_bottom,#fff,rgb(255_255_255/0)_7rem),radial-gradient(circle_at_0%_0%,rgb(181_217_138/0.3),transparent_28rem),radial-gradient(circle_at_100%_100%,rgb(147_218_151/0.3),transparent_28rem)] bg-white" />
      <Container>
        <Reveal><SectionTitle id="specialities-title">Our Specialities</SectionTitle></Reveal>
        <SpecialityGrid items={specialities} compact={compact} />
        <Reveal slow className="mt-8 sm:mt-12 lg:mt-16">
          <FeatureBanner {...doctorsBanner} headingLevel="h3" />
        </Reveal>
      </Container>
    </section>
  );
}
