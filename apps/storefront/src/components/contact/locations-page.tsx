import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Clock, Mail, MapPin, Navigation, Phone } from "lucide-react";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import {
  contactCopy as copy,
  contactSeo,
  directionsHref,
  formatAddress,
  locationGroups,
  type ClinicLocation,
} from "@/content/locations";
import { branchLink } from "@/content/branches";
import { bookingHref, site, tel } from "@/content/site";

/*
 * Contact us: one card per clinic, grouped as on the live page (own clinics, other states, network clinics).
 * Each card follows a facilities-list layout: the place on the left (name, address, landmark, directions) and a
 * tinted panel on the right with the clinic's numbers and the booking button. The shared phone number and email
 * sit in the banner above the list, so each card carries only what is particular to that clinic.
 */
export function LocationsPage() {
  return (
    <>
      {/* banner, as on the insurance page: the head office under a dark green wash, with the title, facts and buttons on the left */}
      <section aria-labelledby="contact-title" className="relative isolate overflow-hidden bg-forest-950">
        <Image src={copy.heroImage} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[50%_45%] lg:left-auto lg:w-3/5" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950 via-forest-950/85 to-forest-950/45 lg:from-40% lg:via-forest-950/80 lg:via-55% lg:to-forest-950/15" />
        <Container className="pb-9 pt-4 sm:pb-14 sm:pt-6">
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/80">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-white">
                {contactSeo.title}
              </li>
            </ol>
          </nav>
          <div className="mt-5 lg:mt-8 lg:max-w-[58%]">
            <h1 id="contact-title" className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-5xl lg:text-6xl">
              {copy.title}
            </h1>
            <p className="mt-4 text-pretty text-lg leading-relaxed text-white/90 sm:mt-5">{copy.intro}</p>
            <ul className="mt-5 flex flex-col gap-x-6 gap-y-2 text-sm font-medium text-white sm:flex-row sm:flex-wrap">
              <li className="inline-flex items-center gap-2">
                <MapPin aria-hidden className="size-4 shrink-0 text-sage" />
                {copy.facts.clinics}
              </li>
              <li className="inline-flex items-center gap-2">
                <Clock aria-hidden className="size-4 shrink-0 text-sage" />
                {copy.facts.hours}
              </li>
            </ul>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <CtaLink href={`${bookingHref}?from=contact-page`}>{copy.book}</CtaLink>
              <CtaLink
                href={tel(site.phone.consult)}
                variant="outline"
                arrow={false}
                className="border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950"
              >
                <Phone aria-hidden className="size-4" /> {copy.callLabel(site.phone.consult)}
              </CtaLink>
              <a
                href={`mailto:${site.email}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 px-2 text-sm font-medium text-white underline-offset-4 transition-colors duration-200 hover:text-sage hover:underline focus-visible:underline"
              >
                <Mail aria-hidden className="size-4 shrink-0" />
                {site.email}
              </a>
            </div>
          </div>
        </Container>
      </section>

      <Container className="pb-8 sm:pb-10 lg:pb-14">
        {locationGroups.map((group) => (
          <section key={group.id} aria-labelledby={`${group.id}-title`} className="mt-8 first:mt-7 sm:mt-12 sm:first:mt-10 lg:mt-14 lg:first:mt-12">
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
    </>
  );
}

function LocationCard({ location: l }: { location: ClinicLocation }) {
  const nameId = `${l.id}-name`;
  const page = branchLink(l);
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
            {page && (
              <Link
                href={page.href}
                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-gold-700 underline-offset-4 hover:underline"
              >
                <ArrowUpRight aria-hidden className="size-4" />
                {page.label}
                {!l.page && <span className="sr-only">: {l.name}</span>}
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
