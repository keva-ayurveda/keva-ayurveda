"use client";

import { useEffect } from "react";
import { Phone, RotateCcw } from "lucide-react";
import * as Sentry from "@sentry/nextjs";
import { failures } from "@store/analytics";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { site, tel } from "@/content/site";

/**
 * Shown when a page throws while rendering. Reported once as `page_crashed`, so a broken page is a line on the
 * analytics dashboard rather than an unexplained drop in a funnel. `reset` asks Next to render the route again.
 */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // React caught this error for the boundary, so Sentry's global handlers never saw it.
    Sentry.captureException(error);
    failures.pageCrashed({ boundary: "route", message: error.message, digest: error.digest });
  }, [error]);

  return (
    <section aria-labelledby="error-title" className="relative isolate overflow-clip py-20 sm:py-28 lg:py-36">
      <div aria-hidden className="bg-mesh absolute inset-0 -z-10" />
      <Container className="text-center">
        <p className="inline-block rounded-full bg-sage-100 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-forest-900">
          Something went wrong
        </p>
        <h1
          id="error-title"
          className="mx-auto mt-5 max-w-2xl text-balance text-4xl font-semibold leading-tight text-forest-900 sm:text-5xl lg:text-6xl"
        >
          This page could not be shown
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
          Please try again. If it keeps happening, our care team at {site.name} is happy to help you directly.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-sage px-7 text-sm font-semibold tracking-wide text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-colors duration-300 hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
          >
            <RotateCcw aria-hidden className="size-4" /> Try again
          </button>
          <CtaLink href="/" variant="outline" arrow={false}>
            Back to home
          </CtaLink>
          <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false}>
            <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
          </CtaLink>
        </div>
      </Container>
    </section>
  );
}
