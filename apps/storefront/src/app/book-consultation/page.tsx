import type { Metadata } from "next";
import Link from "next/link";
import { Clock, MapPin, Phone } from "lucide-react";
import { ConsultationForm } from "@/components/consultation/consultation-form";
import { Container } from "@/components/ui/container";
import { consultationCopy, ONLINE_LOCATION } from "@/content/consultation";
import { bookingHref, clinics, site, tel } from "@/content/site";

const copy = consultationCopy;

export const metadata: Metadata = {
  title: copy.meta.title,
  description: copy.meta.description,
  alternates: { canonical: bookingHref },
};

const clinicCount = clinics.filter((c) => c.name !== ONLINE_LOCATION).length;

/*
 * Book your consultation (client module, see CONSULTATION.md). The shell is static and prerendered; the form is a
 * client component that reads the fees from the API in the browser, so the page builds with no API address.
 * Header and footer come from the root layout. Copy lives in src/content/consultation.ts.
 */
export default function BookConsultationPage() {
  const r = copy.reassurance;
  return (
    <section aria-labelledby="book-consultation-title" className="pb-20 pt-4 sm:pb-24 sm:pt-6">
      <Container>
        <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
          <ol className="flex flex-wrap items-center gap-x-2">
            <li>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-950 hover:underline"
              >
                Home
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-forest-900">
              {copy.title}
            </li>
          </ol>
        </nav>

        <div className="mt-3 max-w-2xl">
          <p className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            {copy.eyebrow}
          </p>
          <h1 id="book-consultation-title" className="font-display text-4xl font-semibold text-forest-900 sm:text-5xl">
            {copy.title}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-soft">{copy.intro}</p>
        </div>

        <div className="mt-8 grid items-start gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
          <ConsultationForm />

          <aside aria-labelledby="what-next-title" className="rounded-[1.75rem] bg-sage/25 p-6 sm:p-8 lg:sticky lg:top-28">
            <h2 id="what-next-title" className="font-display text-xl font-semibold text-forest-900">
              {r.title}
            </h2>
            <ol className="mt-5 space-y-5">
              {r.steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span
                    aria-hidden
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/80 font-display text-sm font-semibold text-gold-700"
                  >
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-medium text-forest-950">{s.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <ul className="mt-6 space-y-3 border-t border-forest-900/10 pt-5 text-sm text-forest-950">
              <li className="flex items-start gap-3">
                <MapPin aria-hidden strokeWidth={1.75} className="mt-0.5 size-4 shrink-0 text-gold-700" />
                {r.clinics(clinicCount)}
              </li>
              <li className="flex items-start gap-3">
                <Clock aria-hidden strokeWidth={1.75} className="mt-0.5 size-4 shrink-0 text-gold-700" />
                {site.hours}
              </li>
            </ul>
            <div className="mt-6 border-t border-forest-900/10 pt-5">
              <p className="text-sm font-medium text-forest-950">{r.callTitle}</p>
              <a
                href={tel(site.phone.consult)}
                className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-gold-700 underline underline-offset-2 transition-colors duration-200 hover:text-forest-950"
              >
                <Phone aria-hidden strokeWidth={1.75} className="size-4" />
                {r.call} {site.phone.consult}
              </a>
            </div>
          </aside>
        </div>
      </Container>
    </section>
  );
}
