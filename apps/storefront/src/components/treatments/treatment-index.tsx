import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Leaf, Phone } from "lucide-react";
import { TreatmentCta } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref, site, tel } from "@/content/site";
import { TREATMENTS_TITLE, treatmentPath } from "@/content/treatments";
import type { Treatment } from "@/content/treatments/types";

/**
 * /treatment: every treatment as a link card (picture, name, the short "for ..." line), under the same
 * photo banner as the other treatment pages. Server-rendered.
 */
export function TreatmentIndexView({ treatments, heroImage }: { treatments: Treatment[]; heroImage?: string }) {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-forest-950">
        {heroImage && <Image src={heroImage} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[70%_35%]" />}
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/95 via-forest-950/80 to-forest-950/55" />
        <Container className="flex min-h-[20rem] flex-col pb-12 pt-4 sm:min-h-[24rem] sm:pb-16 sm:pt-6">
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/80">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-white">
                {TREATMENTS_TITLE}
              </li>
            </ol>
          </nav>
          <div className="mt-6 grid flex-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
            <h1 className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-6xl">{TREATMENTS_TITLE}</h1>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <CtaLink href={`${bookingHref}?from=treatments`}>
                Book an appointment
              </CtaLink>
              <CtaLink
                href={tel(site.phone.treatment)}
                variant="outline"
                arrow={false}
                className="border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950"
              >
                <Phone aria-hidden className="size-4" /> Call {site.phone.treatment}
              </CtaLink>
            </div>
          </div>
        </Container>
      </section>

      <section aria-label="All treatments" className="py-12 sm:py-16">
        <Container>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {treatments.map((t) => (
              <li key={t.id}>
                <Link
                  href={treatmentPath(t.id)}
                  className="group flex h-full cursor-pointer gap-4 rounded-2xl border border-forest-900/10 bg-white/75 p-4 transition-[border-color,box-shadow,background-color] duration-200 hover:border-forest-900/25 hover:bg-white hover:shadow-[0_14px_30px_-18px_rgb(13_31_23/0.45)] sm:p-5"
                >
                  <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-white ring-1 ring-forest-900/10">
                    {t.image ? (
                      <Image src={t.image} alt="" width={251} height={251} sizes="80px" className="size-full object-cover" />
                    ) : (
                      <Leaf aria-hidden className="size-8 text-gold-700" strokeWidth={1.5} />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <h2 className="font-display text-lg font-semibold leading-snug text-forest-900">{t.name}</h2>
                    {t.tagline && <span className="mt-1 text-sm leading-snug text-ink-soft first-letter:uppercase">{t.tagline}</span>}
                    {(t.duration || t.price) && (
                      <span className="mt-2 text-xs font-medium text-forest-900/80">
                        {[t.duration, t.price && `MRP ${t.price}`].filter(Boolean).join(" · ")}
                      </span>
                    )}
                    <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-sm font-semibold text-gold-700">
                      View treatment
                      <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <TreatmentCta />
    </>
  );
}
