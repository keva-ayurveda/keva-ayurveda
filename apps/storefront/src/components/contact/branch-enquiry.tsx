import { Check, PhoneCall } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { branchCopy } from "@/content/locations";
import { whatsappHref } from "@/content/site";

const copy = branchCopy.enquiry;

/**
 * The contact card at the foot of a branch page: a few lines on what the clinic can help with and a button that
 * opens the site's enquiry popup (components/enquiry/enquiry-popup.tsx) with this branch already chosen. Where
 * website enquiries are switched off the button is a WhatsApp chat instead.
 */
export function BranchEnquiry({ clinic, title, whatsappMessage }: { clinic: string; title: string; whatsappMessage: string }) {
  return (
    <section aria-labelledby="branch-enquiry-title" className="bg-sage/25 py-9 sm:py-12 lg:py-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="flex flex-col gap-6 rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-8 md:flex-row md:items-center md:gap-10">
          <div className="min-w-0 flex-1">
            <h2 id="branch-enquiry-title" className="text-balance text-2xl text-forest-900 sm:text-3xl">
              {title}
            </h2>
            <p className="mt-2 text-base text-ink-soft">{copy.intro}</p>
            <ul className="mt-4 space-y-2">
              {copy.points.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm text-forest-900 sm:text-base">
                  <Check aria-hidden className="mt-1 size-4 shrink-0 text-forest-700" strokeWidth={2.25} />
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <EnquiryButton about="" clinic={clinic} href={whatsappHref(whatsappMessage)} arrow={false} className="w-full shrink-0 md:w-auto">
            <PhoneCall aria-hidden className="size-4" />
            {copy.cta}
          </EnquiryButton>
        </div>
      </div>
    </section>
  );
}
