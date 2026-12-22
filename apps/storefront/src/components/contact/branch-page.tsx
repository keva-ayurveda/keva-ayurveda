import Link from "next/link";
import { ArrowUpRight, Clock, MapPin, Navigation, Phone, Sprout } from "lucide-react";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { TreatmentCta } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Icon } from "@/components/ui/icon";
import { branchPages, branchPath, type Branch } from "@/content/branches";
import { specialities } from "@/content/home";
import { branchCopy as copy, branchPlace, branchTitle, contactCopy, contactSeo, directionsHref, formatAddress } from "@/content/locations";
import { bookingHref, site, tel } from "@/content/site";

/*
 * A branch's own page (/locations/<slug>): who and where on the left, the numbers and the booking button in a
 * tinted panel on the right (the Contact us card, grown to a page), then what Keva treats and the other branches.
 * Everything particular to the branch comes from content/branches.ts; nothing here is written per branch.
 */
export function BranchPage({ branch: b }: { branch: Branch }) {
  const title = branchTitle(b);
  const others = branchPages.filter((o) => o.id !== b.id);
  const facts = [
    { icon: MapPin, label: copy.facts.address, value: formatAddress(b) },
    ...(b.landmark ? [{ icon: Navigation, label: copy.facts.landmark, value: b.landmark }] : []),
    { icon: Clock, label: copy.facts.hours, value: site.hours },
  ];

  return (
    <>
      <section aria-labelledby="branch-title" className="py-8 lg:py-12">
        <Container>
          <Breadcrumbs
            items={[
              { name: "Home", href: "/" },
              { name: contactSeo.title, href: contactSeo.path },
              { name: branchPlace(b), href: branchPath(b) },
            ]}
          />

          <div className="mt-6 grid gap-6 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-10">
            <div>
              <p className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
                {copy.eyebrow}
                {b.headOffice && (
                  <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-forest-900">
                    {contactCopy.headOffice}
                  </span>
                )}
              </p>
              <h1 id="branch-title" className="mt-3 text-balance text-3xl font-semibold text-forest-900 sm:text-5xl lg:text-6xl">
                {title}
              </h1>
              {b.opened && (
                <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-sage/40 px-3.5 py-1.5 text-sm font-medium text-forest-950">
                  <Sprout aria-hidden className="size-4" strokeWidth={1.75} />
                  {copy.since(b.opened)}
                </p>
              )}

              <dl className="mt-7 divide-y divide-forest-900/10 border-y border-forest-900/10">
                {facts.map(({ icon: FactIcon, label, value }) => (
                  <div key={label} className="flex gap-4 py-4">
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sage-100 text-forest-800">
                      <FactIcon className="size-5" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <dt className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{label}</dt>
                      <dd className="mt-0.5 text-pretty text-base leading-relaxed text-forest-900 sm:text-lg">
                        {label === copy.facts.address ? <address className="not-italic">{value}</address> : value}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </div>

            {/* the numbers and the two things to do next */}
            <aside aria-label={`Contact ${site.name} ${b.name}`} className="self-start rounded-3xl bg-forest-900 p-5 text-white shadow-soft sm:p-7 lg:sticky lg:top-28">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-sage">{contactCopy.call}</p>
              <ul className="mt-3 space-y-2">
                {b.phones.map((p) => (
                  <li key={p}>
                    <a
                      href={tel(p)}
                      className="flex min-h-12 items-center gap-3 rounded-2xl bg-white/10 px-4 text-lg font-semibold tabular-nums transition-colors duration-200 hover:bg-white/20"
                    >
                      <Phone aria-hidden className="size-4 text-sage" />
                      {p}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-col gap-3">
                <CtaLink href={`${bookingHref}?from=branch-page`} className="w-full">
                  {copy.book}
                </CtaLink>
                <a
                  href={directionsHref(b)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/30 px-7 text-sm font-semibold tracking-wide text-white transition-colors duration-300 hover:bg-white/10"
                >
                  <Navigation aria-hidden className="size-4" />
                  {copy.directions}
                  <span className="sr-only"> to {b.name} (opens Google Maps in a new tab)</span>
                </a>
              </div>
            </aside>
          </div>
        </Container>
      </section>

      {/* What Keva treats: the site's specialities, each linking to its page */}
      <section aria-labelledby="branch-specialities-title" className="bg-sage/25 py-12 lg:py-16">
        <Container>
          <h2 id="branch-specialities-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
            {copy.specialities.title}
          </h2>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-ink-soft sm:text-lg">{copy.specialities.text}</p>
          <ul className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {specialities.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="group flex h-full min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-forest-900/10 bg-ivory px-3.5 py-3 shadow-soft transition-colors duration-200 hover:border-sage hover:bg-white"
                >
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sage/60 text-forest-900">
                    <Icon name={s.icon} className="size-5" />
                  </span>
                  <span className="text-sm font-medium leading-snug text-forest-900 sm:text-base">{s.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* The other branches */}
      <section aria-labelledby="branch-others-title" className="py-12 lg:py-16">
        <Container>
          <h2 id="branch-others-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
            {copy.others.title}
          </h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => (
              <li key={o.id}>
                <Link
                  href={branchPath(o)}
                  className="group flex h-full min-h-16 cursor-pointer items-center gap-3 rounded-2xl border border-forest-900/10 bg-white/75 px-4 py-3 shadow-soft transition-colors duration-200 hover:border-sage"
                >
                  <MapPin aria-hidden className="size-5 shrink-0 text-gold-700" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg leading-snug text-forest-900">{branchPlace(o)}</span>
                    <span className="block text-sm text-ink-soft">
                      {o.city}, {o.state}
                    </span>
                  </span>
                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-gold-700 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </Link>
              </li>
            ))}
          </ul>
          <Link href={contactSeo.path} className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-gold-700 underline underline-offset-4">
            {copy.others.all}
            <ArrowUpRight aria-hidden className="size-4" />
          </Link>
        </Container>
      </section>

      <TreatmentCta eyebrow={copy.cta.eyebrow} title={`Visit ${site.name} ${b.name}`} text={copy.cta.text} />
    </>
  );
}
