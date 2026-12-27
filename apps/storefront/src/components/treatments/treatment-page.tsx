import Image from "next/image";
import Link from "next/link";
import { MapPin, Phone, type LucideIcon } from "lucide-react";
import { pickIcons, rich, TreatmentCta, TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref, site, tel } from "@/content/site";
import { TREATMENTS_TITLE, treatmentPath, type TreatmentEntry } from "@/content/treatments";
import type { Treatment, TreatmentItem } from "@/content/treatments/types";
import { cn } from "@/lib/cn";

const body = "text-[0.9375rem] font-light leading-relaxed text-forest-900/85 sm:text-base";

/** A heading for a list that has none: such a list continues the text above it. */
const fallbackHeading = (packaged: boolean) => (packaged ? "What's included" : "Best for");

/** An icon card: picture, short title, and the line under it. */
function Card({ icon, title, text }: { icon: LucideIcon; title: string; text?: string }) {
  return (
    <li className="flex gap-5">
      <TreatmentIcon icon={icon} plain />
      <div>
        <h3 className="text-base font-semibold leading-snug text-forest-900 sm:text-lg">{rich(title)}</h3>
        {text && <p className={cn("mt-1.5", body)}>{rich(text)}</p>}
      </div>
    </li>
  );
}

const cardOf = (item: TreatmentItem) => (typeof item === "string" ? { title: item } : item);

/** A list's cards. Short, title-only lists (who the treatment is for) are a plain bulleted list instead. */
function Items({ items }: { items: TreatmentItem[] }) {
  if (items.every((item) => typeof item === "string")) {
    return (
      <ul className="mt-6 grid list-disc gap-x-12 gap-y-3 pl-5 marker:text-forest-900 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item} className={cn("pl-1", body)}>
            {rich(item)}
          </li>
        ))}
      </ul>
    );
  }
  const cards = items.map(cardOf);
  const icons = pickIcons(cards);
  return (
    <ul className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">
      {cards.map((card, i) => (
        <Card key={card.title} icon={icons[i]} {...card} />
      ))}
    </ul>
  );
}

/** Two buttons, as in the banner panel: a white "call" beside the green "book". Phones show only "book". */
function HeroActions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row", className)}>
      <CtaLink
        href={tel(site.phone.treatment)}
        variant="outline"
        arrow={false}
        className="border-white bg-white text-forest-950 hover:border-sage hover:bg-sage max-sm:hidden"
      >
        <Phone aria-hidden className="size-4" /> Call {site.phone.treatment}
      </CtaLink>
      <CtaLink href={`${bookingHref}?from=treatment`}>
        Book appointment
      </CtaLink>
    </div>
  );
}

/** The highlighted fact in the banner panel: where the treatment is offered. Time and price are not shown on the site. */
function heroFacts(t: Treatment): { label: string; value: string }[] {
  return t.availableAt ? [{ label: "Available at", value: t.availableAt }] : [];
}

/**
 * A treatment's own page (/treatment/<id>): a banner photo with a dark panel over its lower edge (name,
 * key facts and the two buttons), then the description and each list as icon cards or a bulleted list, with every other treatment in a side list on the right, and the closing call to action.
 * Server-rendered, no client JavaScript. All copy comes from the treatment's content.
 */
export function TreatmentPageView({
  entry,
  hero,
  others,
}: {
  entry: TreatmentEntry;
  hero: { src: string; own: boolean } | null;
  /** Every other treatment, for the side list. */
  others: Treatment[];
}) {
  const { treatment: t } = entry;
  const packaged = Boolean(t.duration || t.price);
  const sections = t.groups.map((group, i) => ({ group, id: `section-${i + 1}` }));
  const facts = heroFacts(t);

  return (
    <>
      <section className="relative isolate">
        {/* the photo; a soft wash at the top keeps the trail readable on any picture */}
        <div className="relative h-[19rem] overflow-hidden bg-forest-950 sm:h-[26rem] lg:h-[max(34rem,min(37.78vw,70svh))]">
          {hero && (
            <Image
              src={hero.src}
              alt=""
              fill
              priority
              sizes="100vw"
              className={cn("object-cover", hero.own ? "object-[50%_40%]" : "object-[70%_35%]")}
            />
          )}
          <span aria-hidden className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-forest-950/75 to-transparent" />
          <Container className="relative pt-4 sm:pt-6">
            <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/85">
              <ol className="flex flex-wrap items-center gap-x-2">
                <li>
                  <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                    Home
                  </Link>
                </li>
                <li aria-hidden>/</li>
                <li>
                  {TREATMENTS_TITLE}
                </li>
                <li aria-hidden>/</li>
                <li aria-current="page" className="text-white">
                  {t.name}
                </li>
              </ol>
            </nav>
          </Container>
        </div>

        {/* the panel sits over the lower edge of the photo and hangs below it */}
        <Container className="relative -mt-8 sm:-mt-10 lg:-mt-12">
          <div className="rounded-3xl bg-forest-950/65 p-5 text-white shadow-[0_24px_60px_-28px_rgb(13_31_23/0.7)] backdrop-blur-md sm:p-8 lg:p-10">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
              <div className="min-w-0">
                <h1 className="text-balance font-display text-3xl font-semibold leading-tight sm:text-4xl">{t.title}</h1>
                {t.tagline && <p className="mt-3 text-base leading-snug text-white/85 first-letter:uppercase sm:text-lg">{t.tagline}</p>}
              </div>
              {/* facts above the buttons, so a long title keeps the width it needs */}
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-start">
                {facts.length > 0 && (
                  <dl className="flex gap-8">
                    {facts.map((f) => (
                      <div key={f.label}>
                        <dt className="text-sm text-white/75">{f.label}</dt>
                        <dd className="mt-1 text-xl font-semibold text-gold-300">{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <HeroActions />
              </div>
            </div>

          </div>
        </Container>
      </section>

      {/* the content on the left; every other treatment on the right, in view while the page scrolls */}
      <Container className="grid gap-8 sm:gap-12 py-9 sm:py-16 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-14">
        <div className="min-w-0">
          <section id="about" aria-labelledby="about-title" className="lg:scroll-mt-8">
            <h2 id="about-title" className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
              About {t.name}
            </h2>
            <div className={cn("mt-6 grid gap-8", t.image && "sm:grid-cols-[minmax(0,1fr)_11rem]")}>
              <div className="space-y-5">
                {[...t.paragraphs, ...(t.closing ?? [])].map((p) => (
                  <p key={p.slice(0, 40)} className={body}>
                    {rich(p)}
                  </p>
                ))}
                {/* the banner already shows this when it is the only fact */}
                {packaged && t.availableAt && (
                  <p className="flex items-start gap-2 pt-3 text-sm leading-relaxed text-ink-soft">
                    <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-700" strokeWidth={1.75} />
                    <span>
                      <span className="font-semibold text-forest-900">Available at:</span> {t.availableAt}
                    </span>
                  </p>
                )}
              </div>
              {t.image && (
                <Image
                  src={t.image}
                  alt=""
                  width={251}
                  height={251}
                  sizes="176px"
                  className="hidden size-44 rounded-3xl bg-white object-cover ring-1 ring-forest-900/10 sm:block"
                />
              )}
            </div>
          </section>

          {sections.map(({ group, id }) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} className="mt-8 border-t border-forest-900/15 pt-9 sm:mt-16 sm:pt-16 lg:scroll-mt-8">
              {/* same size and alignment as the "About" heading above */}
              <h2 id={`${id}-title`} className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
                {group.heading || fallbackHeading(packaged)}
              </h2>
              {group.paragraphs && (
                <div className="mt-6 space-y-5">
                  {group.paragraphs.map((p) => (
                    <p key={p.slice(0, 40)} className={body}>
                      {rich(p)}
                    </p>
                  ))}
                </div>
              )}
              {group.items && <Items items={group.items} />}
            </section>
          ))}
        </div>

        {others.length > 0 && (
          <aside aria-labelledby="others-title" className="hidden lg:block">
            <div className="overflow-hidden rounded-md border border-forest-900/15 bg-white/75 lg:sticky lg:top-24 lg:flex lg:max-h-[calc(100dvh-7rem)] lg:flex-col">
              <h2 id="others-title" className="border-b border-forest-900/15 px-5 py-4 text-base font-bold text-forest-900">
                Other Treatments
              </h2>
              <ul className="divide-y divide-forest-900/10 lg:overflow-y-auto lg:[scrollbar-color:rgb(18_40_30/0.25)_transparent] lg:[scrollbar-width:thin]">
                {others.map((o) => (
                  <li key={o.id}>
                    <Link
                      href={treatmentPath(o.id)}
                      className="flex min-h-12 items-center px-5 py-2.5 text-[0.9375rem] leading-snug text-forest-900/90 transition-colors duration-200 hover:bg-sage/30 hover:text-forest-900"
                    >
                      {o.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </Container>

      <div className="hidden lg:block">
        <TreatmentCta />
      </div>
    </>
  );
}
