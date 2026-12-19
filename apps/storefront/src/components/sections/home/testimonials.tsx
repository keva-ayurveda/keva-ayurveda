import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { Reviews } from "./reviews";
import { VideoTestimonials } from "./video-testimonials";

/**
 * Healing Stories: patient reviews by platform, a link to every story by speciality (/testimonials), then the
 * "Testimonial Diaries" videos. All from kevaayurveda.com.
 */
export function Testimonials() {
  return (
    <section aria-labelledby="testimonials-title" className="bg-sage/25 py-12 sm:py-16 lg:py-24">
      <Container>
        <Reveal>
          <SectionTitle id="testimonials-title">Healing Stories</SectionTitle>
        </Reveal>

        <div className="mt-10">
          <Reveal>
            <Reviews />
            <div className="mt-8 flex justify-center">
              <CtaLink href="/testimonials" variant="outline">
                Read healing stories by speciality
              </CtaLink>
            </div>
          </Reveal>
        </div>

        <div className="mt-12 sm:mt-16">
          <Reveal>
            <SectionTitle as="h3">Testimonial Diaries</SectionTitle>
            <VideoTestimonials />
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
