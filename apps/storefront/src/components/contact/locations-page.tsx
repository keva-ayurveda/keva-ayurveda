import Link from "next/link";
import { ArrowUpRight, Clock, Mail, MapPin, Navigation, Phone } from "lucide-react";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import {
  contactCopy as copy,
  directionsHref,
  formatAddress,
  locationGroups,
  type ClinicLocation,
} from "@/content/locations";
import { bookingHref, site, tel } from "@/content/site";

/*
 * Contact us: one card per clinic, grouped as on the live page (own clinics, other states, network clinics).
 * Each card follows a facilities-list layout: the place on the left (name, address, landmark, directions) and a
 * tinted panel on the right with the clinic's numbers and the booking button. The four shared ways to reach Keva
 * sit above the list, so each card carries only what is particular to that clinic.
 */
export function LocationsPage() {
  const quick = [
    { icon: Phone, label: copy.quick.consult, value: site.phone.consult, href: tel(site.phone.consult) },
    { icon: Phone, label: copy.quick.treatment, value: site.phone.treatment, href: tel(site.phone.treatment) },
    { icon: Mail, label: copy.quick.email, value: site.email, href: `mailto:${site.email}` },
    { icon: Clock, label: copy.quick.hours, value: site.hours, href: null },
  ];

  return (
    <section aria-labelledby="contact-title" className="py-10 lg:py-14">
      <Container>
        <header className="max-w-3xl">
          <p className="mb-4 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            {copy.eyebrow}
          </p>
          <h1 id="contact-title" className="text-balance text-4xl text-forest-900 sm:text-5xl lg:text-6xl">
            {copy.title}
          </h1>
          <p className="mt-4 text-pretty text-base leading-relaxed text-ink-soft sm:mt-6 sm:text-lg">{copy.intro}</p>
        </header>

        <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
          {quick.map(({ icon: Icon, label, value, href }) => (
            <div key={label} className="flex items-center gap-3.5 rounded-2xl border border-forest-900/10 bg-white/75 p-3.5 shadow-soft sm:p-4">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sage-100 text-forest-800 sm:size-11">
                <Icon className="size-5" />
              </span>
              <div className="min-w-0">
                <dt className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{label}</dt>
                <dd className="mt-0.5 text-pretty break-words text-[0.95rem] font-semibold text-forest-900">
                  {href ? (
                    <a href={href} className="transition-colors hover:text-gold-700">
                      {value}
                    </a>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            </div>
          ))}
        </dl>

        {locationGroups.map((group) => (
          <section key={group.id} aria-labelledby={`${group.id}-title`} className="mt-14 lg:mt-20">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-forest-900/10 pb-4">
              <div>
                <h2 id={`${group.id}-title`} className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
                  {group.title}
                </h2>
                <p className="mt-1.5 text-sm text-ink-soft sm:text-base">{group.description}</p>
              </div>
              <p className="text-sm font-medium text-forest-800">
                {group.locations.length} {group.locations.length === 1 ? "clinic" : "clinics"}
              </p>
            </div>
            <ul className="mt-6 space-y-4 lg:space-y-5">
              {group.locations.map((l) => (
                <li key={l.id} id={l.id} className="scroll-mt-28">
                  <LocationCard location={l} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Container>
    </section>
  );
}

function LocationCard({ location: l }: { location: ClinicLocation }) {
  const nameId = `${l.id}-name`;
  return (
    <article
      aria-labelledby={nameId}
      className="grid gap-4 rounded-3xl border border-forest-900/10 bg-white/75 p-3.5 shadow-soft sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-8 lg:p-6"
    >
      <div className="flex gap-3 sm:gap-5">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-cream text-forest-800 sm:size-16 sm:rounded-2xl">
          <MapPin className="size-5 sm:size-7" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3 id={nameId} className="text-xl font-semibold text-forest-900 sm:text-2xl">
              {l.name}
            </h3>
            {l.headOffice && <Pill>{copy.headOffice}</Pill>}
            {l.partner && <Pill>{copy.network}</Pill>}
          </div>
          {l.partner && <p className="mt-1 text-sm font-semibold text-forest-800 sm:text-base">{l.partner}</p>}
          <address className="mt-2 text-pretty text-sm not-italic leading-relaxed text-ink-soft sm:text-base">{formatAddress(l)}</address>
          {l.landmark && (
            <p className="mt-1.5 text-sm text-ink-soft sm:text-base">
              <span className="font-semibold text-forest-900">{copy.landmark}:</span> {l.landmark}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-x-5">
            <a
              href={directionsHref(l)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-gold-700 underline-offset-4 hover:underline"
            >
              <Navigation aria-hidden className="size-4" />
              {copy.directions}
              <span className="sr-only"> to {l.name} (opens Google Maps)</span>
            </a>
            {l.page && (
              <Link
                href={l.page.href}
                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-gold-700 underline-offset-4 hover:underline"
              >
                <ArrowUpRight aria-hidden className="size-4" />
                {l.page.label}
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col justify-center rounded-2xl bg-ivory p-3.5 sm:p-5">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink-soft">{copy.call}</p>
        <ul className="mt-3 flex flex-wrap gap-1.5 sm:gap-2">
          {l.phones.map((p) => (
            <li key={p}>
              <a
                href={tel(p)}
                className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-forest-900/10 bg-white px-3 text-[0.8125rem] font-medium sm:px-3.5 sm:text-sm text-forest-900 transition-colors hover:border-sage hover:bg-sage-100"
              >
                <Phone aria-hidden className="size-3.5 text-forest-800" />
                {p}
              </a>
            </li>
          ))}
        </ul>
        <CtaLink href={`${bookingHref}?from=contact-us`} className="mt-4 min-h-11 self-start px-6">
          {copy.book}
        </CtaLink>
      </div>
    </article>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-xs font-semibold text-forest-900">{children}</span>
  );
}
