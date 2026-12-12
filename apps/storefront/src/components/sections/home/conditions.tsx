import { Reveal } from "@/components/ui/reveal";
import { Container } from "@/components/ui/container";
import { SectionTitle } from "@/components/ui/section-title";
import { ConditionGrid } from "./condition-grid";

/**
 * "Explore Ayurvedic Treatments by Health Category" — the overall condition groups as link cards (8 groups = 2 full rows of 4).
 * Same groups feed the navbar menu (see content/site.ts). Individual conditions live under each group's page.
 * Phones show four cards at first (see ConditionGrid). Plain backdrop; the pinned photo now sits behind Ayurveda Essentials.
 */
export function Conditions() {
  return (
    <section aria-labelledby="conditions-title" className="relative isolate overflow-clip pb-10 pt-10 sm:py-16 lg:pb-24 lg:pt-32">
      {/* clean backdrop: white with a soft sage glow in the top-left and bottom-right corners only, so the photo cards carry the section */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_0%_0%,rgb(181_217_138/0.3),transparent_28rem),radial-gradient(circle_at_100%_100%,rgb(147_218_151/0.3),transparent_28rem)] bg-white lg:bg-[radial-gradient(circle_at_0%_-1.5rem,rgb(181_217_138/0.3),transparent_28rem),radial-gradient(circle_at_100%_100%,rgb(147_218_151/0.3),transparent_28rem)]" />
      <Container>
        <Reveal><SectionTitle id="conditions-title">Explore Ayurvedic Treatments by Health Category</SectionTitle></Reveal>
        <ConditionGrid />
      </Container>
    </section>
  );
}
