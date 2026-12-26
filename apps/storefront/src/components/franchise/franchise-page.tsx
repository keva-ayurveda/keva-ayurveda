import Image from "next/image";
import Link from "next/link";
import { Award, Bone, Brain, Check, HeartPulse, MapPin, Moon, Phone, Scale, Sparkles, Sprout, type LucideIcon } from "lucide-react";
import { FaqList } from "@/components/faq/faq-list";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { franchise, franchiseApplicationHref, franchiseFaqs, type FranchiseIcon } from "@/content/franchise";
import { site, tel } from "@/content/site";

/*
 * The franchise page: the live page's banner as the hero with a dark panel over its lower edge (title and the two
 * buttons, as on a treatment page), then the live page's sections in its order, its questions, and a closing
 * invitation to apply.
 */

const icons: Record<FranchiseIcon, LucideIcon> = {
  weight: Scale,
  joint: Bone,
  sleep: Moon,
  brain: Brain,
  digestive: Sprout,
  skin: Sparkles,
  rejuvenation: HeartPulse,
};

/** `**text**` becomes bold; everything else is plain text. */
function rich(text: string, strong = "font-semibold text-forest-900") {
  return text.split("**").map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className={strong}>
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

const body = "text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]";
const h2 = "text-balance font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl";

/** A ticked list. */
function Ticks({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={className ?? "space-y-3"}>
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3">
          <Check aria-hidden className="mt-1 size-5 shrink-0 text-gold-700" />
          <span className={body}>{rich(item)}</span>
        </li>
      ))}
    </ul>
  );
}

/** A bordered two-column table with a header row, as on the live page; it scrolls sideways if a phone is too narrow. */
function FactTable({ rows, columns }: { rows: string[][]; columns: string[] }) {
  return (
    <div className="mt-6 overflow-x-auto rounded-lg border border-forest-900/15 bg-white shadow-soft">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-forest-900/[0.07] text-forest-900">
            {columns.map((c) => (
              <th key={c} scope="col" className="px-4 py-3.5 text-sm font-semibold uppercase tracking-[0.1em] sm:px-6">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, detail]) => (
            <tr key={label} className="border-t border-forest-900/12">
              <th scope="row" className="w-2/5 px-4 py-4 align-top text-base font-semibold text-forest-900 sm:w-72 sm:px-6">
                {label}
              </th>
              <td className="border-l border-forest-900/12 px-4 py-4 text-pretty text-base leading-relaxed text-forest-900/90 sm:px-6 sm:text-[1.0625rem]">
                {rich(detail)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type WhyGroup = (typeof franchise.why.groups)[number];

/** One "why partner" card: a heading over a ticked list or a paragraph. */
function WhyCard({ group }: { group: WhyGroup }) {
  return (
    <div className="rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-7">
      <h3 className="font-display text-xl font-semibold leading-snug text-forest-900">{group.heading}</h3>
      {group.items && <Ticks items={group.items} className="mt-4 space-y-3" />}
      {group.text && <p className={`${body} mt-4`}>{rich(group.text)}</p>}
    </div>
  );
}

/** The two ways to reach Keva about a franchise: call, or fill in the application form. */
function Actions() {
  return (
    <div className="flex flex-col gap-3 sm:w-fit lg:w-auto">
      <CtaLink
        href={tel(site.phone.consult)}
        variant="outline"
        arrow={false}
        className="w-full justify-center border-white bg-white text-forest-950 hover:border-sage hover:bg-sage"
      >
        <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
      </CtaLink>
      <CtaLink href={franchiseApplicationHref} className="w-full justify-center">
        {franchise.apply}
      </CtaLink>
    </div>
  );
}

export function FranchisePage() {
  const { banner, about, expertise, why, industry, model, presence, recognitions, choose, join } = franchise;
  // The card with the longest list takes the wide column.
  const longest = why.groups.reduce((a, b) => ((b.items?.length ?? 0) > (a.items?.length ?? 0) ? b : a));
  return (
    <>
      <section aria-labelledby="franchise-title" className="relative isolate">
        {/*
         * The live page's banner as the hero. Its wording is drawn into the picture, so it is shown whole (never
         * cropped) on a block of the picture's own night blue: room above for the trail, and below for the panel.
         */}
        <div className="bg-[#04163f] pb-10 sm:pb-12 lg:pb-14">
          <Container className="pt-4 sm:pt-6">
            <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/85">
              <ol className="flex flex-wrap items-center gap-x-2">
                <li>
                  <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                    Home
                  </Link>
                </li>
                <li aria-hidden>/</li>
                <li aria-current="page" className="text-white">
                  {franchise.title}
                </li>
              </ol>
            </nav>
          </Container>
          <Image
            src={banner.src}
            alt={banner.alt}
            width={banner.width}
            height={banner.height}
            priority
            sizes="(min-width: 1920px) 1920px, 100vw"
            className="mx-auto h-auto w-full max-w-[1920px]"
          />
        </div>

        {/* the panel sits over the lower edge of the banner and hangs below it, as on a treatment page */}
        <Container className="relative -mt-8 sm:-mt-10 lg:-mt-12">
          <div className="rounded-3xl bg-forest-950/80 p-5 text-white shadow-[0_24px_60px_-28px_rgb(13_31_23/0.7)] backdrop-blur-md sm:p-8 lg:p-10">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
              <div className="min-w-0">
                <h1 id="franchise-title" className="text-pretty font-display text-2xl font-semibold leading-tight sm:text-3xl lg:text-4xl">
                  {franchise.heading}
                </h1>
                <p className="mt-3 text-pretty text-base leading-snug text-white/85 sm:text-lg">{franchise.lead}</p>
              </div>
              <Actions />
            </div>
          </div>
        </Container>
      </section>

      <Container className="pb-9 sm:pb-12 lg:pb-16">
        {/* about Keva, then what it treats, each across the full width */}
        <div className="mt-7 sm:mt-10 space-y-8 sm:space-y-12 lg:mt-14 lg:space-y-16">
          <section aria-labelledby="franchise-about">
            <h2 id="franchise-about" className={h2}>
              {about.heading}
            </h2>
            <div className="mt-5 space-y-4">
              {about.paragraphs.map((p) => (
                <p key={p} className={body}>
                  {rich(p)}
                </p>
              ))}
            </div>
          </section>

          <section aria-labelledby="franchise-expertise">
            <h2 id="franchise-expertise" className={h2}>
              {expertise.heading}
            </h2>
            <p className={`${body} mt-5`}>{expertise.intro}</p>
            <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              {expertise.items.map((item) => (
                <li key={item.text} className="flex items-center gap-4">
                  <TreatmentIcon icon={icons[item.icon]} plain />
                  <span className="text-base font-medium leading-snug text-forest-900">{item.text}</span>
                </li>
              ))}
            </ul>
            <p className={`${body} mt-5`}>{rich(expertise.closing)}</p>
          </section>
        </div>

        {/* why partner: three groups */}
        <section aria-labelledby="franchise-why" className="mt-9 sm:mt-14 lg:mt-20">
          <h2 id="franchise-why" className={h2}>
            {why.heading}
          </h2>
          <p className={`${body} mt-4 max-w-4xl`}>{rich(why.intro)}</p>
          {/* the two short cards stacked on the left, the long one (franchise support) beside them */}
          <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-6">
            <div className="grid gap-5 lg:gap-6">
              {why.groups
                .filter((group) => group !== longest)
                .map((group) => (
                  <WhyCard key={group.heading} group={group} />
                ))}
            </div>
            <WhyCard group={longest} />
          </div>
        </section>

        {/* the industry */}
        <section aria-labelledby="franchise-industry" className="mt-9 sm:mt-14 rounded-3xl bg-sage-100 px-5 py-7 sm:px-8 sm:py-9 lg:mt-20 lg:px-10">
          <h2 id="franchise-industry" className={h2}>
            {industry.heading}
          </h2>
          <div className="mt-4 max-w-4xl space-y-3">
            {industry.paragraphs.map((p) => (
              <p key={p} className={body}>
                {rich(p)}
              </p>
            ))}
          </div>
        </section>

        {/* the business model, as a two-column table */}
        <section aria-labelledby="franchise-model" className="mt-9 sm:mt-14 lg:mt-20">
          <h2 id="franchise-model" className={h2}>
            {model.heading}
          </h2>
          <FactTable columns={model.columns} rows={model.rows} />
        </section>

        {/* presence */}
        <section aria-labelledby="franchise-presence" className="mt-9 sm:mt-14 lg:mt-20">
          <h2 id="franchise-presence" className={h2}>
            {presence.heading}
          </h2>
          <div className="mt-4 max-w-4xl space-y-3">
            {presence.paragraphs.map((p) => (
              <p key={p} className={body}>
                {rich(p)}
              </p>
            ))}
          </div>
        </section>

        {/* recognitions, beside the reasons to choose Keva */}
        <div className="mt-9 sm:mt-14 grid gap-7 sm:gap-10 lg:mt-20 lg:grid-cols-2 lg:gap-16">
          <section aria-labelledby="franchise-recognitions">
            <h2 id="franchise-recognitions" className={h2}>
              {recognitions.heading}
            </h2>
            <ul className="mt-5 space-y-3">
              {recognitions.items.map((item) => (
                <li key={item} className="flex items-start gap-3">
                  <Award aria-hidden className="mt-1 size-5 shrink-0 text-gold-700" />
                  <span className={body}>{rich(item)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="franchise-choose">
            <h2 id="franchise-choose" className={h2}>
              {choose.heading}
            </h2>
            <Ticks items={choose.items} className="mt-5 space-y-3" />
          </section>
        </div>

        {/* the live page's questions */}
        <section aria-labelledby="franchise-faq" className="mt-9 sm:mt-14 lg:mt-20">
          <h2 id="franchise-faq" className={h2}>
            {franchise.faqHeading}
          </h2>
          <FaqList faqs={franchiseFaqs} name="franchise-faq" className="mt-6" />
        </section>

        {/* the closing invitation: the heading, who it is open to, and the way to apply */}
        <section
          aria-labelledby="franchise-join"
          className="mt-9 sm:mt-14 rounded-3xl bg-forest-950 p-6 text-white sm:p-9 lg:mt-20 lg:p-12"
        >
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
            <div className="min-w-0">
              <h2 id="franchise-join" className="text-balance font-display text-2xl font-semibold leading-tight sm:text-3xl">
                {join.heading}
              </h2>
              <p className="mt-3 flex items-start gap-2 text-base font-medium text-sage sm:text-lg">
                <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" /> {join.note}
              </p>
            </div>
            <CtaLink href={franchiseApplicationHref}>{franchise.apply}</CtaLink>
          </div>
        </section>
      </Container>
    </>
  );
}
