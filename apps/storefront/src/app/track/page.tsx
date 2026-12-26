import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { Container } from "@/components/ui/container";
import { TrackSkeleton, TrackView } from "@/components/store/checkout/track-view";

export const metadata: Metadata = {
  title: "Track your order",
  description: "Track a Keva Ayurveda shop order with your order number and the email or mobile number used at checkout.",
  alternates: { canonical: "/track" },
  robots: { index: false, follow: true },
};

/**
 * Guest order tracking. The heading is static and prerendered; the form reads `?number=` and
 * this tab's checkout hand-off, so it renders in the browser behind Suspense.
 */
export default function TrackPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <section aria-labelledby="track-title" className="pb-12 sm:pb-24 pt-8 sm:pt-16">
      <Container className="max-w-4xl">
        <p className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
          <span aria-hidden className="h-px w-8 bg-current opacity-60" />
          Order status
        </p>
        <h1 id="track-title" className="text-4xl text-forest-950 sm:text-5xl">
          Track your order
        </h1>
        <p className="mt-4 max-w-xl leading-relaxed text-ink-soft">
          Enter your order number and the email or mobile number you used at checkout. No account needed.
        </p>
        <div className="mt-8">
          <Suspense fallback={<TrackSkeleton />}>
            <TrackView />
          </Suspense>
        </div>
      </Container>
    </section>
  );
}
