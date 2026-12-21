import Link from "next/link";
import { FaqShutterStyle } from "@/components/faq/faq-list";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref } from "@/content/site";
import { healingStories, healingStoriesNote } from "@/content/testimonials";
import { StoriesBrowser } from "./stories-browser";

/**
 * Healing Stories (patient testimonials): one page. Under the title, speciality pills filter a full-width
 * accordion with one row per speciality (src/components/testimonials/stories-browser.tsx); the note on where
 * the reviews can be verified and the booking band close the page.
 */
export function HealingStoriesPage() {
  return (
    <>
      <section className="pt-4 sm:pt-6">
        <Container>
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-950 hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-forest-900">Healing Stories</li>
            </ol>
          </nav>

          <h1 className="mt-3 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">Healing Stories</h1>
        </Container>
      </section>

      <section className="pb-8 pt-5 sm:pb-12 sm:pt-6">
        <Container>
          <FaqShutterStyle />
          <StoriesBrowser groups={healingStories} />
          <p className="mt-6 text-sm leading-relaxed text-ink-soft sm:mt-8">{healingStoriesNote}</p>
        </Container>
      </section>

      <section className="bg-sage/25 py-12 sm:py-16">
        <Container className="flex flex-col items-center text-center">
          <h2 className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">Start your healing journey</h2>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-ink-soft">Talk to a Keva Ayurveda doctor about your condition.</p>
          <CtaLink href={`${bookingHref}?from=testimonials`} className="mt-6">
            Book an appointment
          </CtaLink>
        </Container>
      </section>
    </>
  );
}
