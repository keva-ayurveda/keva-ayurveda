import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/container";
import { DeferredBackdrop } from "@/components/ui/deferred-backdrop";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { FaqList } from "@/components/faq/faq-list";
import { faqs } from "@/content/home";

/** How many questions the homepage shows before sending the reader to the FAQ page. */
const HOME_FAQS = 5;

/** FAQ's: the first few questions, one answer open at a time; the rest are on /faqs. */
export function Faq() {
  return (
    <section aria-labelledby="faq-title" className="relative isolate overflow-clip py-9 sm:py-16 lg:py-24">
      {/* same treatment as the category and essentials sections: pinned (parallax) light photo under a pale wash */}
      <DeferredBackdrop src="/images/wash/support.webp" className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/85" />
      <Container>
        <Reveal>
          <SectionTitle id="faq-title">FAQ&apos;s</SectionTitle>
        </Reveal>
        <Reveal delay={120} className="mx-auto mt-7 sm:mt-10 max-w-3xl">
          <FaqList faqs={faqs.slice(0, HOME_FAQS)} name="home-faq" />
          <div className="mt-8 text-center">
            <Link
              href="/faqs"
              className="group inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border border-forest-900/25 bg-white/60 px-7 text-sm font-semibold text-forest-900 backdrop-blur-md transition-[background-color,color,border-color] duration-300 hover:border-forest-900 hover:bg-forest-900 hover:text-ivory"
            >
              Show more
              <span className="sr-only"> questions</span>
              <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
