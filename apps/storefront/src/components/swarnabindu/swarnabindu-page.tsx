import Image from "next/image";
import { Apple, Brain, Check, Download, Ear, ShieldPlus, Wind, type LucideIcon } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { PageHero } from "@/components/pages/page-hero";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { whatsappHref } from "@/content/site";
import { swarnabindu, type SwarnabinduIcon } from "@/content/swarnabindu";
import type { SwarnabinduDates } from "@/lib/swarnabindu";

/*
 * The Swarnabindu Prashana page: the live page's opening beside its picture, what the drops do, their general
 * features, and the year's dates as a table beside the poster (from the admin, or built in: lib/swarnabindu.ts). "Check dates" jumps to the table (`#swarnabindu`,
 * the live page's anchor); "Enquire about dates" opens the enquiry popup. Server-rendered.
 */

const icons: Record<SwarnabinduIcon, LucideIcon> = {
  immunity: ShieldPlus,
  digestion: Apple,
  memory: Brain,
  allergy: Wind,
  senses: Ear,
};

const body = "text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]";
const h2 = "text-balance font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl";

export function SwarnabinduPage({ year }: { year: SwarnabinduDates }) {
  const { features, general, dates } = swarnabindu;
  const poster = year.poster;
  return (
    <>
      <PageHero id="swarnabindu-title" title={swarnabindu.title} paragraphs={swarnabindu.intro} image={swarnabindu.image}>
        <CtaLink href="#swarnabindu" arrow={false}>
          {swarnabindu.checkDates}
        </CtaLink>
        <EnquiryButton href={whatsappHref(swarnabindu.enquiryMessage)} about={swarnabindu.enquiryMessage} tag={swarnabindu.enquiryTag} variant="outline">
          {swarnabindu.enquire}
        </EnquiryButton>
      </PageHero>

      <Container className="pb-9 sm:pb-12 lg:pb-16">
        <section aria-labelledby="swarnabindu-features" className="mt-7 sm:mt-10 lg:mt-14">
          <h2 id="swarnabindu-features" className={h2}>
            {features.heading}
          </h2>
          <ul className="mt-6 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {features.items.map((item) => (
              <li key={item.text} className="flex items-start gap-4">
                <TreatmentIcon icon={icons[item.icon]} plain />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold uppercase tracking-[0.1em] text-gold-700">{item.label}</h3>
                  <p className="mt-1 text-pretty text-base font-medium leading-snug text-forest-900 sm:text-[1.0625rem]">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="swarnabindu-general" className="mt-8 sm:mt-12 lg:mt-16">
          <h2 id="swarnabindu-general" className={h2}>
            {general.heading}
          </h2>
          <ul className="mt-5 max-w-4xl space-y-3">
            {general.items.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <Check aria-hidden className="mt-1 size-5 shrink-0 text-gold-700" />
                <span className={body}>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* `swarnabindu` is the live page's anchor for the dates; scroll-mt keeps the heading clear of the fixed header. */}
        <section id="swarnabindu" aria-labelledby="swarnabindu-dates" className="mt-8 sm:mt-12 scroll-mt-28 lg:mt-16">
          <h2 id="swarnabindu-dates" className={h2}>
            {dates.heading(year.year)}
          </h2>
          <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-12">
            <div className="overflow-x-auto rounded-lg border border-forest-900/15 bg-white shadow-soft">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-forest-900/[0.07] text-forest-900">
                    {dates.columns.map((c) => (
                      <th key={c} scope="col" className="px-4 py-3.5 text-sm font-semibold uppercase tracking-[0.1em] sm:px-6">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {year.rows.map(({ month, date, day }) => (
                    <tr key={`${month}-${date}`} className="border-t border-forest-900/12">
                      <th scope="row" className="px-4 py-3.5 text-base font-semibold text-forest-900 sm:px-6">
                        {month}
                      </th>
                      <td className="border-l border-forest-900/12 px-4 py-3.5 text-base tabular-nums text-forest-900/90 sm:px-6 sm:text-[1.0625rem]">{date}</td>
                      <td className="border-l border-forest-900/12 px-4 py-3.5 text-base text-forest-900/90 sm:px-6 sm:text-[1.0625rem]">{day}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <Image
                src={poster.src}
                alt={poster.alt}
                width={poster.width}
                height={poster.height}
                sizes="(min-width: 1024px) 24rem, (min-width: 640px) 28rem, 100vw"
                className="mx-auto h-auto w-full max-w-md rounded-lg border border-forest-900/15 shadow-soft lg:max-w-none"
              />
              <a
                href={poster.src}
                download={dates.downloadName(year.year, poster.src)}
                className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-forest-900 underline-offset-4 hover:underline focus-visible:underline"
              >
                <Download aria-hidden className="size-4 text-gold-700" />
                {dates.download(year.year)}
              </a>
            </div>
          </div>
        </section>
      </Container>
    </>
  );
}
