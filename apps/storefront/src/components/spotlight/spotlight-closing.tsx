import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal } from "@/components/ui/reveal";
import { spotlightClosing } from "@/content/spotlight";

/** The close of the story: the vision line, and the two things a reader can do next. */
export function SpotlightClosing() {
  return (
    <section aria-labelledby="closing-title" className="bg-sage/35 py-14 lg:py-20">
      <Container className="text-center">
        <Reveal>
          <h2 id="closing-title" className="text-3xl text-forest-900 sm:text-5xl">{spotlightClosing.title}</h2>
          <p className="mt-4 font-display text-2xl tracking-tight text-gold-700 sm:text-4xl">{spotlightClosing.line}</p>
          <p className="mx-auto mt-4 max-w-2xl leading-relaxed text-ink-soft">{spotlightClosing.text}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <CtaLink href={spotlightClosing.primary.href}>{spotlightClosing.primary.label}</CtaLink>
            <CtaLink href={spotlightClosing.secondary.href} variant="outline">{spotlightClosing.secondary.label}</CtaLink>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
