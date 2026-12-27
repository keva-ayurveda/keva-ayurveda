import Image from "next/image";
import Link from "next/link";
import { Phone } from "lucide-react";
import { DiseaseList } from "@/components/diseases/disease-list";
import { TreatmentCta } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { additionalSpecialities, diseaseLinks, diseasePath } from "@/content/disease-links";
import { diseases } from "@/content/diseases";
import { additionalIndex, diseasesIndex } from "@/content/diseases-index";
import { conditionCategories } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";

type Entry = { anchor: string; label: string; slug: string; aliases?: string[] };
type Group = { id: string; label?: string; items: Entry[] };

const intros = new Map(diseases.map((d) => [d.slug, d.intro]));

/**
 * A disease list page: photo banner, the page's intro with a search box beside it, then every disease as a card
 * with a short intro and a link to its own page. Each card carries an anchor id, so `<page>#<anchor>` scrolls to
 * it (clear of the sticky header) and the card is outlined. The cards and the search are in `DiseaseList`.
 */
function DiseaseListView({ title, intro, heroImage, groups }: { title: string; intro: string; heroImage: string; groups: Group[] }) {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-forest-950">
        <Image src={heroImage} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[70%_35%]" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/95 via-forest-950/80 to-forest-950/55" />
        <Container className="flex min-h-[20rem] flex-col pb-9 pt-4 sm:min-h-[24rem] lg:min-h-[max(24rem,min(26.67vw,70svh))] sm:pb-16 sm:pt-6">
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

      <section className="py-9 sm:py-16">
        <Container>
          <DiseaseList
            title={title}
            intro={intro}
            groups={groups.map((g) => ({
              id: g.id,
              label: g.label,
              items: g.items.map((d) => ({ anchor: d.anchor, aliases: d.aliases, label: d.label, href: diseasePath(d.slug), intro: intros.get(d.slug) })),
            }))}
          />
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
