import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, Clock, Leaf, MapPin, Phone } from "lucide-react";
import { JumpLinks } from "@/components/treatments/jump-links";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref, site, tel } from "@/content/site";
import { treatmentPath } from "@/content/treatments";
import type { Treatment, TreatmentGroup, TreatmentHub } from "@/content/treatments/types";
import { cn } from "@/lib/cn";

/** `**text**` becomes bold; everything else is plain text. */
function rich(text: string) {
  return text.split("**").map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-forest-900">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

const body = "text-base leading-relaxed text-forest-900/85";

function Group({ group }: { group: TreatmentGroup }) {
  return (
    <div>
      {group.heading && <h3 className="font-display text-lg font-semibold leading-snug text-forest-900">{group.heading}</h3>}
      {group.paragraphs?.map((p) => (
        <p key={p.slice(0, 40)} className={cn(body, "mt-4 max-w-3xl")}>
          {rich(p)}
        </p>
      ))}
      {group.items && (
        <ul className={cn("space-y-3", group.heading && "mt-4")}>
          {group.items.map((item) => {
            // a card with a title and a line (the treatment's own page shows both): here, the name and what it is, or just the line
            const line = typeof item === "string" ? item : /benefit/i.test(group.heading) ? item.text : `${item.title} – ${item.text}`;
            return (
              <li key={line} className="flex gap-3 text-[15px] leading-relaxed text-forest-900/90 sm:text-base">
                <span aria-hidden className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                  <Check className="size-3" strokeWidth={2.5} />
                </span>
                <span>{rich(line)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TreatmentCard({ treatment: t }: { treatment: Treatment }) {
  const lists = t.groups.filter((g) => g.heading && g.items && !g.paragraphs);
  // two headed lists (Benefits + Indications) sit side by side from `sm`
  const sideBySide = lists.length === 2 && t.groups.length === 2;
  return (
    <>
      {/* No box: a line separates one treatment from the next. Anchors stop 5rem from the top (globals.css); desktop adds a little for the header's top bar. */}
      <article
        id={t.id}
        aria-labelledby={`${t.id}-title`}
        className="border-t border-forest-900/15 py-10 first:border-t-0 first:pt-0 last:pb-0 sm:py-12 lg:scroll-mt-8"
      >
        {/* other spellings of the id that old links use */}
        {t.altIds?.map((alt) => <span key={alt} id={alt} aria-hidden className="block lg:scroll-mt-8" />)}
        {/* A tall picture; beside it the name with the short "for ..." line close under it. Same width as the text below, so the duration and price end where the paragraphs end. */}
        <header className="flex max-w-3xl items-stretch gap-4 sm:gap-6">
          <span className="grid size-20 shrink-0 place-items-center self-start overflow-hidden rounded-2xl bg-white ring-1 ring-forest-900/10 sm:size-28">
            {t.image ? (
              <Image src={t.image} alt="" width={251} height={251} sizes="(min-width: 640px) 112px, 80px" className="size-full object-cover" />
            ) : (
              <Leaf aria-hidden className="size-8 text-gold-700 sm:size-10" strokeWidth={1.5} />
            )}
          </span>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
            <h2 id={`${t.id}-title`} className="text-balance font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
              {t.title}
            </h2>
            {(t.tagline || t.duration || t.price) && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                {t.tagline && <p className="text-sm font-medium leading-snug text-gold-700 first-letter:uppercase sm:text-base">{t.tagline}</p>}
                {(t.duration || t.price) && (
                  <ul className="flex flex-wrap gap-2 text-sm font-medium text-forest-900">
                    {t.duration && (
                      <li className="inline-flex items-center gap-1.5 rounded-full bg-sage-100 px-3 py-1">
                        <Clock aria-hidden className="size-4" strokeWidth={1.75} />
                        <span className="sr-only">Duration: </span>
                        {t.duration}
                      </li>
                    )}
                    {t.price && <li className="inline-flex items-center rounded-full bg-sage-100 px-3 py-1">MRP {t.price}</li>}
                  </ul>
                )}
              </div>
            )}
          </div>
        </header>

        <div className="mt-6 max-w-3xl space-y-4">
          {t.paragraphs.map((p) => (
            <p key={p.slice(0, 40)} className={body}>
              {rich(p)}
            </p>
          ))}
        </div>

        {t.groups.length > 0 && (
          <div className={cn("mt-8 grid gap-x-12 gap-y-8", sideBySide && "sm:grid-cols-2")}>
            {t.groups.map((g, i) => (
              <Group key={g.heading || i} group={g} />
            ))}
          </div>
        )}

        {t.closing && (
          <div className="mt-8 max-w-3xl space-y-4">
            {t.closing.map((p) => (
              <p key={p.slice(0, 40)} className={body}>
                {rich(p)}
              </p>
            ))}
          </div>
        )}

        <p className="mt-6">
          <Link
            href={treatmentPath(t.id)}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-gold-700 underline underline-offset-4 transition-colors duration-200 hover:text-forest-900"
          >
            More about {t.name} <ArrowRight aria-hidden className="size-4" />
          </Link>
        </p>

        {t.availableAt && (
          <footer className="mt-2">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-ink-soft">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-700" strokeWidth={1.75} />
              <span>
                <span className="font-semibold text-forest-900">Available at:</span> {t.availableAt}
              </span>
            </p>
          </footer>
        )}
      </article>
    </>
  );
}

/**
 * A treatment listing page: a photo banner with the title and intro, a jump list, then one card per treatment (each with the
 * anchor id the old site uses, and a link to the treatment's own page at /treatment/<id>), a link to the sister page and the closing call to action.
 * Server-rendered, no client JavaScript. All copy comes from `hub`.
 */
export function TreatmentHubView({ hub, sibling }: { hub: TreatmentHub; sibling?: Pick<TreatmentHub, "slug" | "title"> }) {
  const count = hub.items.length;
  // only what the client list needs, not the whole copy
  const links = hub.items.map(({ id, name }) => ({ id, name }));
  return (
    <>
      {/* banner: photo under a dark green wash; trail top left, title and intro on the left, buttons on the right */}
      <section className="relative isolate overflow-hidden bg-forest-950">
        {hub.heroImage && <Image src={hub.heroImage} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[70%_35%]" />}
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
                {hub.title}
              </li>
            </ol>
          </nav>
          <div className="mt-6 grid flex-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
            <div className="max-w-2xl">
              <h1 className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-6xl">{hub.title}</h1>
              {hub.intro.map((p) => (
                <p key={p.slice(0, 40)} className="mt-5 text-base leading-relaxed text-white/90">
                  {rich(p)}
                </p>
              ))}
            </div>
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

      <section className="py-10 sm:py-14">
        <Container className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-12">
          {/* phones and tablets: the list folds away */}
          <details className="group rounded-2xl border border-forest-900/10 bg-white/75 lg:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 px-4 text-sm font-semibold text-forest-900 [&::-webkit-details-marker]:hidden">
              Jump to a treatment ({count})
              <ChevronDown aria-hidden className="size-5 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <nav aria-label="Treatments on this page" className="border-t border-forest-900/10 p-2">
              <JumpLinks items={links} />
            </nav>
          </details>

          {/* desktop: the list sits on the right and stays in view while the cards scroll */}
          <nav aria-label="Treatments on this page" className="hidden lg:order-last lg:block">
            <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto p-1.5 [scrollbar-color:rgb(18_40_30/0.25)_transparent] [scrollbar-width:thin]">
              <p className="px-3 pb-2 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">On this page</p>
              <JumpLinks items={links} />
            </div>
          </nav>

          <div className="min-w-0">
            {hub.items.map((t) => (
              <TreatmentCard key={t.id} treatment={t} />
            ))}
          </div>
        </Container>
      </section>

      <section aria-labelledby="treatments-cta-title" className="bg-sage/25 py-14 sm:py-20">
        <Container className="max-w-3xl text-center">
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-forest-900/70">Talk to a doctor</p>
          <h2 id="treatments-cta-title" className="mt-4 text-balance font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            Not sure which treatment suits you?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-forest-900/85 sm:text-lg">
            Our doctors will understand your condition and suggest the right treatment for you.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <CtaLink href={`${bookingHref}?from=treatments`}>
              Book your consultation
            </CtaLink>
            <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false}>
              <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
            </CtaLink>
          </div>
          {sibling && (
            <p className="mt-8">
              <Link
                href={`/${sibling.slug}`}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-gold-700 underline underline-offset-4 transition-colors duration-200 hover:text-forest-900"
              >
                See {sibling.title} <ArrowRight aria-hidden className="size-4" />
              </Link>
            </p>
          )}
        </Container>
      </section>
    </>
  );
}
