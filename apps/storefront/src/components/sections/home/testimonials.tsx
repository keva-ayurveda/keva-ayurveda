import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { YoutubeIcon } from "@/components/ui/social-icons";
import { videoTestimonials } from "@/content/home";
import { homeReviews } from "@/content/home-reviews";
import { site } from "@/content/site";
import { Reviews } from "./reviews";
import { VideoTestimonials } from "./video-testimonials";

/**
 * Healing Stories: patient reviews by platform (the original three, then every story from /testimonials posted there), a link to every story by speciality (/testimonials), then the
 * patient videos ("What our patients say") with a link to Keva's YouTube channel. All from kevaayurveda.com.
 */
export function Testimonials() {
  return (
    <section aria-labelledby="testimonials-title" className="bg-sage/25 pb-9 pt-8 sm:pb-16 sm:pt-10 lg:pb-24 lg:pt-14">
      <Container>
        <Reveal>
          <SectionTitle id="testimonials-title">Healing Stories</SectionTitle>
        </Reveal>

        <div className="mt-7 sm:mt-10">
          <Reveal>
            <Reviews platforms={homeReviews} />
            <div className="mt-4 flex justify-center sm:mt-5">
              <CtaLink href="/testimonials" variant="link" className="px-3">
                Read healing stories by speciality
              </CtaLink>
            </div>
          </Reveal>
        </div>

        <div className="mt-8 sm:mt-16">
          <Reveal>
            <SectionTitle as="h3">What our patients say</SectionTitle>
            <VideoTestimonials ids={videoTestimonials} />
            <div className="mt-4 flex justify-center sm:mt-5">
              <CtaLink href={site.youtubeVideos} variant="link" external className="px-3">
                <YoutubeIcon className="size-5" /> Watch more on our YouTube channel
              </CtaLink>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
