import type { Metadata } from "next";
import { ConsultationForm } from "@/components/consultation/consultation-form";
import { FreshOnReturn } from "@/components/ui/fresh-on-return";
import { Container } from "@/components/ui/container";
import { consultationCopy } from "@/content/consultation";
import { bookingHref } from "@/content/site";

const copy = consultationCopy;

export const metadata: Metadata = {
  title: copy.meta.title,
  description: copy.meta.description,
  alternates: { canonical: bookingHref },
};

/*
 * Book your consultation (client module, see CONSULTATION.md). The shell is static and prerendered; the form is a
 * client component that reads the fees from the API in the browser, so the page builds with no API address.
 * Header and footer come from the root layout. Copy lives in src/content/consultation.ts.
 */
export default function BookConsultationPage() {
  return (
    <section aria-labelledby="book-consultation-title" className="pb-10 pt-5 sm:pb-24 sm:pt-10">
      <Container>
        {/* Once the booking is done the confirmation is the page: the title stays for screen readers only. */}
        <div className="group mx-auto max-w-5xl">
          <h1 id="book-consultation-title" className="font-display text-3xl font-semibold text-forest-900 group-has-[[data-booking-done]]:sr-only sm:text-5xl">
            {copy.title}
          </h1>
          <div className="mt-4 group-has-[[data-booking-done]]:mt-0 sm:mt-8">
            {/* a fresh form each visit: nothing typed earlier comes back after a route change */}
            <FreshOnReturn>
              <ConsultationForm />
            </FreshOnReturn>
          </div>
        </div>
      </Container>
    </section>
  );
}
