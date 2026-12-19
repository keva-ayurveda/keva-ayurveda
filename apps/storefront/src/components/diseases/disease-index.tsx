import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Phone } from "lucide-react";
import { TreatmentCta } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { additionalSpecialities, diseaseLinks, diseasePath } from "@/content/disease-links";
import { diseases } from "@/content/diseases";
import { additionalIndex, diseasesIndex } from "@/content/diseases-index";
import { conditionCategories } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";

type Entry = { anchor: string; label: string; slug: string };
type Group = { id: string; label?: string; items: Entry[] };

const intros = new Map(diseases.map((d) => [d.slug, d.intro]));

/**
 * A disease list page: photo banner, the page's intro, then every disease as a card with a short intro and a
 * link to its own page. Each card carries an anchor id, so `<page>#<anchor>` scrolls to it (clear of the
 * sticky header) and the card is outlined. Server-rendered.
 */
function DiseaseListView({ title, intro, heroImage, groups }: { title: string; intro: string; heroImage: string; groups: Group[] }) {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-forest-950">
        <Image src={heroImage} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[70%_35%]" />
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
                {title}
              </li>
            </ol>
          </nav>
          <div className="mt-6 grid flex-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
            <h1 className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-6xl">{title}</h1>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <CtaLink href={`${bookingHref}?from=diseases`}>
                Book an appointment
              </CtaLink>
              <CtaLink
                href={tel(site.phone.consult)}
                variant="outline"
                arrow={false}
                className="border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950"
              >
                <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
              </CtaLink>
            </div>
          </div>
        </Container>
      </section>

      <section className="py-12 sm:py-16">
        <Container>
          <p className="max-w-3xl text-base leading-relaxed text-forest-900/90 sm:text-lg">{intro}</p>
          <div className="mt-10 space-y-10 sm:mt-12 sm:space-y-12">
            {groups.map((g) => (
              <section key={g.id} aria-label={g.label ? undefined : title} aria-labelledby={g.label ? `group-${g.id}` : undefined}>
                {g.label && (
                  <h2 id={`group-${g.id}`} className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
                    {g.label}
                  </h2>
                )}
                <ul className={g.label ? "mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"}>
                  {g.items.map((d) => (
                    <li key={d.anchor} id={d.anchor} className="group/entry flex scroll-mt-28 lg:scroll-mt-36">
                      <Link
                        href={diseasePath(d.slug)}
                        className="group flex w-full cursor-pointer flex-col rounded-2xl border border-forest-900/10 bg-white/75 p-5 transition-[border-color,box-shadow,background-color] duration-200 hover:border-forest-900/25 hover:bg-white hover:shadow-[0_14px_30px_-18px_rgb(13_31_23/0.45)] group-target/entry:border-gold-500 group-target/entry:bg-white group-target/entry:ring-2 group-target/entry:ring-gold-500/40"
                      >
                        <h3 className="font-display text-lg font-semibold leading-snug text-forest-900">{d.label}</h3>
                        <span className="mt-2 line-clamp-3 text-sm leading-relaxed text-ink-soft">{intros.get(d.slug)}</span>
                        <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-gold-700">
                          Read more
                          <span className="sr-only"> about {d.label}</span>
                          <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Container>
      </section>

      <TreatmentCta />
    </>
  );
}

/** /diseases: every disease, grouped by the home page's condition categories. Anchors are the page slugs: /diseases#<slug>. */
export function DiseaseIndexView() {
  const groups = conditionCategories
    .map((c) => ({
      id: c.id,
      label: c.label,
      items: diseaseLinks.filter((d) => d.category === c.id).map((d) => ({ anchor: d.slug, label: d.label, slug: d.slug })),
    }))
    .filter((g) => g.items.length > 0);
  return <DiseaseListView {...diseasesIndex} groups={groups} />;
}

/** /additional-specialities: the original page's conditions in its order, each under its original anchor. */
export function AdditionalSpecialitiesView() {
  return <DiseaseListView {...additionalIndex} groups={[{ id: "all", items: additionalSpecialities }]} />;
}
