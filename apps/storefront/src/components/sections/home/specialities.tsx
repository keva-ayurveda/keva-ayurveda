import { Reveal } from "@/components/ui/reveal";
import { Container } from "@/components/ui/container";
import { SectionTitle } from "@/components/ui/section-title";
import { SpecialityGrid } from "./speciality-grid";

/**
 * "Our Ayurveda Specialities" — the 12 specialities as link cards (4 × 3 on desktop), weight management first.
 * They are shown here instead of in the navbar. Phones show six cards at first (see SpecialityGrid). Plain white backdrop,
 * no parallax photo, so it runs straight on from the hero.
 */
export function Specialities() {
  return (
    <section aria-labelledby="specialities-title" className="relative isolate overflow-clip pb-10 pt-10 sm:py-16 lg:pb-24 lg:pt-32">
      {/* clean backdrop: white with a soft sage glow in the top-left and bottom-right corners only, so the photo cards carry
          the section. It is the same white as the strip under the hero photo, and on desktop the top-left glow continues the
          hero's own (both centred 1.5rem above this section's top), so hero and section read as one surface with no band.
          Below desktop the hero ends in plain white, so a white fade over the top 7rem keeps the glow from starting at a hard edge. */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(to_bottom,#fff,rgb(255_255_255/0)_7rem),radial-gradient(circle_at_0%_0%,rgb(181_217_138/0.3),transparent_28rem),radial-gradient(circle_at_100%_100%,rgb(147_218_151/0.3),transparent_28rem)] bg-white lg:bg-[radial-gradient(circle_at_0%_-1.5rem,rgb(181_217_138/0.3),transparent_28rem),radial-gradient(circle_at_100%_100%,rgb(147_218_151/0.3),transparent_28rem)]" />
      <Container>
        <Reveal><SectionTitle id="specialities-title">Our Ayurveda Specialities</SectionTitle></Reveal>
        <SpecialityGrid />
      </Container>
    </section>
  );
}
