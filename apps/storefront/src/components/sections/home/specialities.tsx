import { Reveal } from "@/components/ui/reveal";
import { Container } from "@/components/ui/container";
import { SectionTitle } from "@/components/ui/section-title";
import { SpecialityGrid } from "./speciality-grid";

/**
 * "Our Ayurveda Specialities" — the 12 specialities as link cards (4 × 3 on desktop), weight management first.
 * They are shown here instead of in the navbar. Phones show six cards at first (see SpecialityGrid).
 */
export function Specialities() {
  return (
    <section aria-labelledby="specialities-title" className="relative isolate overflow-clip pb-10 pt-10 sm:py-16 lg:pb-24 lg:pt-32">
      {/* pinned photo (parallax): the page scrolls over it on desktop; plain background on touch / reduced motion */}
      <div
        aria-hidden
        className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed"
        style={{ backgroundImage: "url('/images/end-to-end.webp')" }}
      />
      <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/80" />
      <Container>
        <Reveal><SectionTitle id="specialities-title">Our Ayurveda Specialities</SectionTitle></Reveal>
        <SpecialityGrid />
      </Container>
    </section>
  );
}
