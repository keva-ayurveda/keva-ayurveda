import { createElement } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Baby,
  BatteryLow,
  Bed,
  Bug,
  CalendarDays,
  Check,
  Carrot,
  CigaretteOff,
  Citrus,
  Clock,
  Coffee,
  Dna,
  Droplets,
  FlaskRound,
  GlassWater,
  HeartPulse,
  Milk,
  Pill,
  ShowerHead,
  Snowflake,
  Stethoscope,
  Thermometer,
  Utensils,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { BookConsultationCard } from "@/components/consultation/book-consultation-card";
import { DoctorPopCard } from "@/components/doctors/doctor-pop-card";
import { pickIcons, TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Reveal } from "@/components/ui/reveal";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { SectionTitle } from "@/components/ui/section-title";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { diseasePath } from "@/content/disease-links";
import { bookingHref, site, tel } from "@/content/site";
import { diseaseData, type DiseasePage, type DiseaseSection } from "@/content/diseases";
import { cn } from "@/lib/cn";
import { itemOf, layoutDisease, type Block, type Layout, type Part } from "@/lib/disease-layout";

/*
 * A disease page. The copy's sections are planned by lib/disease-layout: one fixed order on every page,
 * one layout per kind of section (symptoms as line-icon rows, Panchakarma as icon + name + line, external
 * therapies as numbered steps, medicines as tick tiles, home remedies as cards, plain lists as bullets,
 * joined sections as panels), and never the same layout twice in a row. This file only draws the layouts,
 * which are the treatment and speciality pages' own (components/treatments, components/speciality).
 */

/** Words of the disease copy the shared icon rules do not know. Tried before them. */
const DISEASE_ICON_RULES: [RegExp, LucideIcon][] = [
  [/\bfever|temperature/i, Thermometer],
  [/\bcold\b|\bchills?\b/i, Snowflake],
  [/palpitat|heartbeat|\bheart\b/i, HeartPulse],
  [/sweat|discharge|\burin/i, Droplets],
  [/fatigue|\btired|\bweak|letharg|low energy/i, BatteryLow],
  [/infection|bacteri|\bfung|\bviral|microb/i, Bug],
  [/genetic|heredit|hormon|thyroid/i, Dna],
  [/menstr|\bperiods?\b|\bcycles?\b/i, CalendarDays],
  [/fertil|pregnan|conceiv|ovulat|conception/i, Baby],
  [/smok|alcohol|tobacco/i, CigaretteOff],
  [/exercis|\bwalk|\bswim|physical activity|\bactive\b/i, Activity],
  [/\bwater\b|hydrat|\bfluids?\b/i, GlassWater],
  [/\bmilk\b|\bghee\b|butter/i, Milk],
  [/\btea\b|decoction|kashaya|kwath|\bsoup\b/i, Coffee],
  [/arishta|asava|\btonic\b|syrup|\bjuice\b/i, FlaskRound],
  [/churna|choorna|gulika|gutika|\bvati\b|guggulu|rasayan|tablet|medicin|medicat/i, Pill],
  [/lemon|\bamla\b|gooseberry|citrus|pomegranate|\bfruits?\b/i, Citrus],
  [/\bseeds?\b|\bgrains?\b|barley|\brice\b|millet|\bfib(er|re)\b|fenugreek|sesame/i, Wheat],
  [/vegetable|gourd|spinach|garlic|ginger|turmeric|\bleaf\b|\bleaves\b/i, Carrot],
  [/appetite|\bmeals?\b|\beat(ing)?\b|\bfoods?\b|\bdiet|digest/i, Utensils],
  [/hygiene|\bwash|\bclean/i, ShowerHead],
  [/routine|\bregular|schedule|\bdaily\b/i, Clock],
  [/\brest\b|\bbed\b/i, Bed],
  [/doctor|consult|specialist|supervis/i, Stethoscope],
];

type Item = { title: string; text?: string };

/** The thin bar under a centred heading, as on the treatment pages. */
const Rule = () => <span aria-hidden className="mx-auto mt-4 block h-1 w-16 rounded-full bg-gold-500" />;

const itemKey = (x: Item) => x.title + (x.text ?? "");

/** A plain bulleted list; "name: text" items show the name in bold. */
function Bullets({ items, className }: { items: Item[]; className?: string }) {
  return (
    <ul className={cn("list-disc space-y-3 pl-5 marker:text-gold-700", className)}>
      {items.map((x) => (
        <li key={itemKey(x)} className="pl-1 text-base leading-snug text-forest-900 sm:text-lg">
          {x.text ? (
            <>
              <strong className="font-semibold">{x.title}</strong>: <span className="text-forest-900/85">{x.text}</span>
            </>
          ) : (
            x.title
          )}
        </li>
      ))}
    </ul>
  );
}

/** A block's list, drawn in the layout the planner chose for it. */
function Items({ layout, items: raw }: { layout: Layout; items: string[] }) {
  const items = raw.map(itemOf);

  if (layout === "bullets") {
    return <Bullets items={items} className="mt-8 grid gap-x-12 gap-y-4 space-y-0 sm:mt-10 sm:grid-cols-2" />;
  }

  const icons = pickIcons(items, DISEASE_ICON_RULES);

  if (layout === "signs") {
    return (
      <ul className="mt-10 grid gap-x-10 gap-y-9 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((x, i) => (
          <li key={itemKey(x)} className="flex items-center gap-5">
            <span className="grid size-14 shrink-0 place-items-center">
              {createElement(icons[i], { "aria-hidden": true, className: "size-11 text-gold-500", strokeWidth: 1.3 })}
            </span>
            <p className="text-[15px] leading-relaxed text-forest-900/90 sm:text-base">
              {x.text ? (
                <>
                  <strong className="block font-semibold text-forest-900">{x.title}</strong>
                  {x.text}
                </>
              ) : (
                x.title
              )}
            </p>
          </li>
        ))}
      </ul>
    );
  }

  if (layout === "steps") {
    return (
      <ol className={cn("mt-10 grid gap-x-10 gap-y-10 sm:mt-12", items.length > 1 && "sm:grid-cols-2", items.length > 2 && "lg:grid-cols-3")}>
        {items.map((x, i) => (
          <li key={itemKey(x)} className="border-t-2 border-gold-500/50 pt-5">
            <span aria-hidden className="font-display text-3xl font-semibold leading-none text-gold-700">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="mt-3 text-lg font-semibold leading-snug text-forest-900">{x.title}</h3>
            {x.text && <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{x.text}</p>}
          </li>
        ))}
      </ol>
    );
  }

  if (layout === "tiles") {
    return (
      <ul className="mt-10 grid gap-3 sm:mt-12 sm:grid-cols-2">
        {items.map((x) => (
          <li key={itemKey(x)} className="flex gap-3 rounded-2xl border border-forest-900/10 bg-white/70 p-4 text-[15px] leading-relaxed text-forest-900/90 sm:text-base">
            <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
              <Check className="size-3.5" strokeWidth={2.2} />
            </span>
            <span>
              {x.text ? (
                <>
                  <strong className="font-semibold text-forest-900">{x.title}</strong>: {x.text}
                </>
              ) : (
                x.title
              )}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  if (layout === "cards") {
    return (
      <ul className="mt-10 flex flex-wrap justify-center gap-5 sm:mt-12">
        {items.map((x, i) => (
          <li
            key={itemKey(x)}
            className="flex w-full flex-col items-center rounded-[1.75rem] border border-forest-900/10 bg-ivory px-6 py-8 text-center shadow-soft sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.834rem)]"
          >
            <span className="grid size-14 place-items-center rounded-full bg-sage/60 text-forest-900">
              {createElement(icons[i], { "aria-hidden": true, className: "size-6", strokeWidth: 1.5 })}
            </span>
            <h3 className="mt-5 font-display text-lg font-semibold leading-snug text-forest-900">{x.title}</h3>
            {x.text && <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{x.text}</p>}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="mt-10 grid gap-x-12 gap-y-10 sm:mt-12 sm:grid-cols-2">
      {items.map((x, i) => (
        <li key={itemKey(x)} className="flex gap-5">
          <TreatmentIcon icon={icons[i]} />
          <div>
            <h3 className="text-lg font-semibold leading-snug text-forest-900">{x.title}</h3>
            {x.text && <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{x.text}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Several sections of one kind, joined: side by side in panels, or as rows with the name on the left. */
function Parts({ layout, parts }: { layout: Layout; parts: Part[] }) {
  if (layout === "stack") {
    return (
      <dl className="mt-10 divide-y divide-forest-900/15 border-y border-forest-900/15 sm:mt-12">
        {parts.map((p) => (
          <div key={p.heading} className="grid gap-3 py-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
            <dt className="font-display text-xl font-semibold leading-snug text-forest-900">{p.heading}</dt>
            <dd>
              {p.paragraphs.map((t) => (
                <p key={t.slice(0, 40)} className="mb-3 text-base leading-relaxed text-forest-900/85">{t}</p>
              ))}
              <Bullets items={p.items.map(itemOf)} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <div className={cn("mt-10 grid gap-5 sm:mt-12 md:grid-cols-2", parts.length > 2 && "lg:grid-cols-3")}>
      {parts.map((p) => (
        <section key={p.heading} className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-7">
          <h3 className="font-display text-xl font-semibold leading-snug text-forest-900">{p.heading}</h3>
          {p.paragraphs.map((t) => (
            <p key={t.slice(0, 40)} className="mt-3 text-base leading-relaxed text-forest-900/85">{t}</p>
          ))}
          <Bullets items={p.items.map(itemOf)} className="mt-4" />
        </section>
      ))}
    </div>
  );
}

/** A table kept from the original page. It scrolls sideways inside its own box on narrow screens; the first column is the row's name. */
function SectionTable({ table, caption }: { table: NonNullable<DiseaseSection["table"]>; caption: string }) {
  return (
    <div className="mt-8 overflow-hidden rounded-2xl border border-forest-900/15 bg-white/75 shadow-soft sm:mt-10">
      <Table className="text-[15px] leading-normal sm:text-base">
        <caption className="sr-only">{caption}</caption>
        <TableHeader className="bg-sage-100 [&_tr]:border-forest-900/15">
          <TableRow className="hover:bg-transparent">
            {table.head.map((h) => (
              <TableHead key={h} scope="col" className="h-auto px-4 py-3 font-semibold text-forest-900">
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {table.rows.map((r) => (
            <TableRow key={r.join("|")} className="border-forest-900/10 hover:bg-sage-100/40">
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="px-4 py-3 text-left align-top font-semibold text-forest-900">
                    {c}
                  </th>
                ) : (
                  <TableCell key={i} className="whitespace-normal px-4 py-3 align-top text-forest-900/90">
                    {c}
                  </TableCell>
                ),
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** A run of blocks (about the disease, or its treatment): centred heading with a rule, the text, then the table and the list. */
function BlockGroup({ blocks, image, tinted }: { blocks: Block[]; image?: string; tinted?: boolean }) {
  if (!blocks.length) return null;
  return (
    <section className={cn("relative isolate overflow-clip py-14 sm:py-20", tinted && "bg-sage/25")}>
      {/* optional photo behind the group: pinned (parallax) on desktop, plain on touch and reduced motion, under a pale wash */}
      {image && (
        <>
          <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" style={{ backgroundImage: `url('${image}')` }} />
          <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/90" />
        </>
      )}
      <Container>
        {blocks.map((b, i) => (
          <Reveal key={`${b.kind}-${i}`} className={cn(i > 0 && "mt-12 border-t border-forest-900/15 pt-12 sm:mt-16 sm:pt-16")}>
            <SectionTitle className="sm:text-3xl lg:text-4xl">{b.heading}</SectionTitle>
            <Rule />
            {b.paragraphs.length > 0 && (
              <div
                className={cn(
                  "mt-8 space-y-5",
                  b.layout === "note" && "rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-8",
                )}
              >
                {b.paragraphs.map((p) => (
                  <p key={p.slice(0, 40)} className="text-base leading-relaxed text-forest-900/85 sm:text-lg">
                    {p}
                  </p>
                ))}
              </div>
            )}
            {b.table && <SectionTable table={b.table} caption={b.heading} />}
            {b.parts ? <Parts layout={b.layout} parts={b.parts} /> : b.items.length > 0 && <Items layout={b.layout} items={b.items} />}
          </Reveal>
        ))}
      </Container>
    </section>
  );
}

/** The booking card: the page's own "contact us" line (or the clinic's standing one) beside a Book now button. */
function BookingCard({ text }: { text: string }) {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <div className="grid items-center gap-6 rounded-3xl bg-forest-900 px-6 py-8 sm:px-10 sm:py-10 lg:grid-cols-[1fr_auto] lg:gap-16">
          <p className="text-[15px] leading-[1.85] text-ivory/90 sm:text-lg">{text}</p>
          <div className="flex">
            <CtaLink href={`${bookingHref}?from=disease`}>Book now</CtaLink>
          </div>
        </div>
      </Container>
    </section>
  );
}

/** The clinic's own line (from its Additional Specialities page), used when a disease's copy has no contact text. */
const DEFAULT_CONTACT = "Consult our Doctors at Keva Ayurveda for an accurate diagnosis of your condition followed by in depth treatment regime.";

/**
 * Disease page (also used as an ad landing page). Full-width banner with the booking card on it (desktop); on phones the card sits below the banner.
 * Then the numbers, what the disease is, the doctors, its treatment, and links to the related diseases. Only the original site's content is shown.
 * The header and footer come from the root layout.
 */
export function DiseaseLanding({ disease: c }: { disease: DiseasePage }) {
  const d = diseaseData(c);
  const plan = layoutDisease(c.sections);
  const relatedIcons = pickIcons(d.related.map((r) => ({ title: r.label })), DISEASE_ICON_RULES);
  return (
    <>
      {/* banner: full-width photo, mirrored so the people sit on the left. Left: the disease name and buttons. Right: the booking card (desktop). */}
      <section className="relative isolate overflow-hidden bg-ivory lg:bg-forest-950">
        <div aria-hidden className="absolute inset-0 -z-20 overflow-hidden">
          <Image src={c.image} alt={c.imageAlt} fill priority sizes="100vw" className="scale-x-[-1] object-cover object-center" />
        </div>
        {/* phones: ivory fade. desktop: a light tint over the photo, with a darker corner only behind the title and buttons */}
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-ivory/20 via-ivory/90 to-ivory lg:bg-none lg:bg-forest-950/20" />
        <span aria-hidden className="absolute inset-0 -z-10 hidden lg:block bg-[radial-gradient(70%_80%_at_0%_100%,rgb(13_31_23/0.75),transparent_70%)]" />

        <Container className="grid gap-8 pb-16 pt-24 sm:pt-28 lg:min-h-[34rem] lg:grid-cols-[1fr_24rem] lg:items-end lg:gap-12 lg:pb-16 lg:pt-32">
          <div className="flex max-w-xl flex-col gap-6">
            <h1 className="text-balance font-display text-[2.4rem] font-semibold leading-[1.05] text-forest-950 sm:text-7xl lg:text-white">{c.headline}</h1>
            <div className="flex flex-wrap gap-3">
              <CtaLink href={`${bookingHref}?from=disease`}>Book your consultation</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" className="lg:border-white/40 lg:text-white lg:hover:bg-white lg:hover:text-forest-950">Call {site.phone.consult}</CtaLink>
            </div>
          </div>

          <div className="hidden lg:block">
            <BookConsultationCard variant="glass" from="disease" />
          </div>
        </Container>
      </section>

      {/* phones: the booking card below the banner */}
      <section className="bg-ivory py-10 lg:hidden">
        <Container className="max-w-xl">
          <BookConsultationCard variant="solid" from="disease" />
        </Container>
      </section>

      {/* numbers: one row on desktop */}
      <section className="relative z-10 bg-sage/25 py-10 sm:py-14 lg:-mt-20 lg:bg-transparent">
        <Container>
          <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-forest-900/10 bg-sage-100 shadow-soft sm:grid-cols-4 sm:rounded-3xl">
            {d.stats.map((s, i) => (
              <div
                key={s.label}
                className={cn(
                  "border-forest-900/10 px-3 py-4 text-center sm:px-4 sm:py-6",
                  i % 2 === 1 && "border-l",
                  i >= 2 && "border-t",
                  i > 0 ? "sm:border-l sm:border-t-0" : "sm:border-l-0",
                )}
              >
                <dd className="font-sans text-2xl font-semibold leading-none tabular-nums text-forest-950 sm:text-3xl lg:text-[1.7rem] xl:text-3xl">
                  {s.value.toLocaleString("en-IN")}
                  {s.suffix}
                </dd>
                <dt className="mt-1.5 text-[11px] font-medium leading-tight text-ink-soft sm:text-sm">{s.label}</dt>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      {/* about the disease */}
      <BlockGroup blocks={plan.about} image="/images/end-to-end.webp" />

      {/* doctors */}
      {d.doctors.length > 0 && (
        <section className="relative isolate overflow-hidden py-12 sm:py-16">
          <Container>
            <SectionTitle className="sm:text-3xl lg:text-4xl">Doctors who treat {c.condition}</SectionTitle>
            <Rule />
            <ul className="mt-10 grid gap-6 pt-16 md:grid-cols-3">
              {d.doctors.map((doc) => (
                <li key={doc.slug} className="grid">
                  <DoctorPopCard doctor={doc} />
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {/* treatment and lifestyle */}
      <BlockGroup blocks={plan.treatment} tinted />

      {/* the booking card, on every disease page */}
      <BookingCard text={plan.contact ?? DEFAULT_CONTACT} />

      {/* the other diseases of the same category, as link cards (the speciality pages' "explore" design), and a last booking button */}
      <section className="relative isolate overflow-clip py-14 sm:py-20">
        <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center" style={{ backgroundImage: "url('/images/experience.webp')" }} />
        <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/70" />
        <Container>
          {d.related.length > 0 && (
            <>
              <SectionTitle className="sm:text-3xl lg:text-4xl">More in {d.categoryLabel}</SectionTitle>
              <Rule />
              <ul className="mt-10 grid gap-5 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
                {d.related.map((r, i) => (
                  <li key={r.slug}>
                    <Link
                      href={diseasePath(r.slug)}
                      className="group flex h-full cursor-pointer items-center gap-4 rounded-2xl bg-white p-5 shadow-soft ring-1 ring-forest-900/5 transition-[translate,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-lift motion-reduce:hover:translate-y-0"
                    >
                      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sage-100 text-forest-900 ring-1 ring-gold-500/40 transition-colors duration-300 group-hover:bg-sage">
                        {createElement(relatedIcons[i], { "aria-hidden": true, className: "size-6", strokeWidth: 1.5 })}
                      </span>
                      <span className="min-w-0 flex-1 font-display text-lg font-semibold leading-tight text-forest-900">{r.label}</span>
                      <ArrowUpRight aria-hidden className="size-4 shrink-0 text-forest-900 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className={cn("flex flex-wrap justify-center gap-3", d.related.length > 0 && "mt-12")}>
            <CtaLink href={`${bookingHref}?from=disease`}>Make an appointment</CtaLink>
            <CtaLink href="/diseases" variant="outline">View all diseases</CtaLink>
          </div>
        </Container>
      </section>
    </>
  );
}
