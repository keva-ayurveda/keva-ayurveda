import { Phone } from "lucide-react";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref, site, tel } from "@/content/site";

/** The site's closing consultation band (same wording and buttons as the disease pages), for the end of a post. */
export function ConsultCta() {
  return (
    <section aria-labelledby="consult-title" className="bg-sage/25 py-14 sm:py-20">
      <Container className="max-w-3xl text-center">
        <p className="text-xs font-medium uppercase tracking-[0.22em] text-forest-900/70">Talk to a doctor</p>
        <h2 id="consult-title" className="mt-4 text-balance font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
          Want advice for your own health?
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-forest-900/85 sm:text-lg">
          An article can only explain so much. Our doctors will understand your symptoms and suggest the right
          treatment for you.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <CtaLink href={`${bookingHref}?from=blog`}>
            Book your consultation
          </CtaLink>
          <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false}>
            <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
          </CtaLink>
        </div>
      </Container>
    </section>
  );
}
