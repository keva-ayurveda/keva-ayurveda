import Image from "next/image";
import { CtaLink } from "@/components/ui/cta-link";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { SectionTitle } from "@/components/ui/section-title";
import { cn } from "@/lib/cn";
import { whyChoose, whyTagline } from "@/content/home";
import { bookingHref } from "@/content/site";
import { WhyChooseMobile } from "./why-choose-mobile";

/** Soft colour glow behind each row; alternates so rows feel distinct (palette tints only). */
const GLOWS = [
  "bg-[radial-gradient(closest-side,rgb(169_184_135/0.55),transparent)]",
  "bg-[radial-gradient(closest-side,rgb(205_207_218/0.9),transparent)]",
] as const;

/**
 * "What Makes Keva Ayurveda Different" — the tagline, then five alternating rows: big heading, short text, button, and a rounded photo
 * over a soft glow. Layout after the "Even" reference; content from kevaayurveda.com.
 */
export function WhyChoose() {
  return (
    <section aria-labelledby="why-title" className="relative isolate overflow-clip py-9 sm:py-12 lg:py-16">
      <Container>
        <Reveal slow repeat>
          <SectionTitle id="why-title">What Makes Keva Ayurveda Different</SectionTitle>
          <p className="mt-3 text-balance text-center font-display text-lg text-gold-700 sm:text-xl lg:mt-4 lg:text-2xl">{whyTagline}</p>
        </Reveal>

        <div className="mt-4">
          <WhyChooseMobile items={whyChoose} />
        </div>

        <ol className="mt-6 hidden space-y-2 lg:block">
          {whyChoose.map((w, i) => {
            const flip = i % 2 === 1;
            const external = w.cta.href.startsWith("tel:");
            const href = w.cta.href === "appointment" ? `${bookingHref}?from=why-choose` : w.cta.href;
            return (
              <li key={w.title} className="relative">
                <div aria-hidden className={cn("pointer-events-none absolute -z-10 aspect-square w-[60%] -translate-y-1/2 blur-2xl", GLOWS[i % 2], flip ? "right-[22%] top-1/2" : "left-[22%] top-1/2")} />
                <div className={cn("grid items-center gap-6 lg:grid-cols-2 lg:gap-14 lg:py-8", flip && "lg:[&>*:first-child]:order-2")}>
                  <Reveal slow repeat>
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[1.75rem] bg-sand shadow-lift">
                      <Image src={w.image} alt={w.alt} fill sizes="(min-width:1024px) 40vw, 100vw" className="object-cover" />
                    </div>
                  </Reveal>
                  <Reveal slow repeat delay={250}>
                    <div className={cn("max-w-md", flip && "lg:ml-auto")}>
                      <h3 className="text-balance text-4xl leading-[1.05] text-forest-900 sm:text-5xl">{w.title}</h3>
                      <p className="mt-4 font-sans text-base font-light leading-relaxed text-ink-soft">{w.text}</p>
                      <div className="mt-6">
                        <CtaLink href={href} external={external}>{w.cta.label}</CtaLink>
                      </div>
                    </div>
                  </Reveal>
                </div>
              </li>
            );
          })}
        </ol>
      </Container>
    </section>
  );
}
