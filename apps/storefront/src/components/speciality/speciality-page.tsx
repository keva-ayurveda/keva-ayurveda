import Image from "next/image";
import Link from "next/link";
import { Activity, Bandage, CircleDot, Smile, Sprout, ArrowUpRight, Baby, Bone, Brain, CalendarCheck, ClipboardList, Droplets, Dumbbell, FlaskConical, Flame, Flower2, HeartPulse, Leaf, Moon, PersonStanding, Pill, Salad, Scale, ShieldCheck, Sparkles, Stethoscope, Waves, Zap, type LucideIcon } from "lucide-react";
import { BookConsultationCard } from "@/components/consultation/book-consultation-card";
import { DoctorsRow } from "@/components/doctors/doctors-row";
import { BmiCalculator } from "@/components/speciality/bmi-calculator";
import { VideoTestimonials } from "@/components/sections/home/video-testimonials";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal, Stagger, StaggerItem } from "@/components/ui/reveal";
import { SpecialityConditions } from "@/components/speciality/speciality-conditions";
import { SPEC_ICON } from "@/components/speciality/speciality-icons";
import { CountUp } from "@/components/ui/count-up";
import { doctors, specialities, trustStats } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";
import { specialityConditions } from "@/content/speciality-conditions";
import type { SpecialityPage, SpecialitySection } from "@/content/specialityPages";
import { cn } from "@/lib/cn";
import type { Doctor } from "@/types";

/** Which doctors treat each speciality (matched on the doctor's specialties and areas). */
const DOCTOR_MATCH: Record<string, RegExp> = {
  "weight-management": /weight|metabolic|obes|diabet|thyroid|cholesterol|pcod/i,
  "spine-joint-care": /joint|spine|arthritis|sciatica|spondyl|back/i,
  "panchakarma-treatment": /panchakarma|detox/i,
  "skin-care": /skin|psoria|acne|dermat/i,
  "insomnia-stress-management": /insomnia|stress|sleep|anxiety/i,
  "cholesterol-management": /cholesterol|lipid|heart|blood pressure|hypertension/i,
  "infertility-management": /fertil|pcod|pregnan|women/i,
  "hair-care": /hair|skin/i,
  "paralysis-management": /paralysis|neuro|parkinson/i,
  "parkinson-management": /parkinson|paralysis|neuro/i,
  "women-care": /women|pcod|pregnan|fertil|thyroid/i,
  "piles-ayurveda-treatment": /piles|fissure|fistula|digestive|anorectal/i,
};

/** Every doctor with a photo, in panel order, the ones whose specialties match this speciality first. */
function treatingDoctors(slug: string): Doctor[] {
  const re = DOCTOR_MATCH[slug];
  const withPhoto = doctors.filter((d) => d.cutout);
  const treats = (d: Doctor) => !!re && re.test([...(d.specialties ?? []), ...(d.areas ?? [])].join(" "));
  return [...withPhoto.filter(treats), ...withPhoto.filter((d) => !treats(d))];
}

/** Bolds the first `budget` words across the body paragraphs (about 20% of the text), leaving the rest regular. */
function boldBudget(paras: string[], budget: number) {
  let left = budget;
  return paras.map((t) => {
    const words = t.split(" ");
    const k = Math.min(left, words.length);
    left -= k;
    return { bold: words.slice(0, k).join(" "), rest: words.slice(k).join(" ") };
  });
}

/** Closing lines that invite the reader to book (shown in the call-to-action band, not inside the panels). */
const CLOSING = /believes in a holistic|can find reviews|invite you|interested in learning more/i;

/** Bolds doctor names in running text, so the people behind the care stand out as the eye moves down the page. */
function emphasise(t: string) {
  const parts = t.split(/(Dr\.? (?:[A-Z][a-z]+)(?: [A-Z][a-z]+)?)/g);
  return parts.map((part, i) =>
    /^Dr\.? /.test(part) ? <strong key={i} className="font-semibold text-forest-900">{part}</strong> : part,
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl">{children}</h2>;
}

/** One icon per item: the first keyword rule whose icon isn't already used wins, otherwise the next free icon from `pool`. */
function assignIcons(items: string[], rules: [RegExp, LucideIcon][], pool: LucideIcon[]): LucideIcon[] {
  const used = new Set<LucideIcon>();
  return items.map((t) => {
    const hit = rules.find(([re, I]) => re.test(t) && !used.has(I))?.[1] ?? pool.find((I) => !used.has(I)) ?? Leaf;
    used.add(hit);
    return hit;
  });
}

const HIGHLIGHT_ICONS: [RegExp, LucideIcon][] = [
  [/follow-?up/i, CalendarCheck],
  [/yoga/i, PersonStanding],
  [/treatment plan/i, ClipboardList],
  [/diet/i, Salad],
  [/test|lipid|investigation|radiology|blood/i, FlaskConical],
  [/procedure|panchakarma/i, Waves],
  [/prescri|medic/i, Pill],
  [/consult/i, Stethoscope],
];

const BENEFIT_ICONS: [RegExp, LucideIcon][] = [
  [/sleep/i, Moon],
  [/stress|concentration|memory/i, Brain],
  [/hair|graying|dandruff|scalp/i, Sparkles],
  [/acne|blemish/i, CircleDot],
  [/tone|texture/i, Smile],
  [/itching|rash/i, Bandage],
  [/nourish/i, Sprout],
  [/eczema|psoriasis|conditions/i, ShieldCheck],
  [/skin/i, Droplets],
  [/sperm|ovum|conception|motility/i, Baby],
  [/vitality|vigor|erectile/i, Zap],
  [/cholesterol/i, HeartPulse],
  [/weight|fat\b|circumference/i, Scale],
  [/digest|metabol/i, Flame],
  [/detox/i, Droplets],
  [/muscle|spasm/i, Dumbbell],
  [/joint|mobility|pain|inflammation|supportive tissue/i, Bone],
  [/circulation|hormone|harmone/i, Activity],
  [/cyst|fibroid|liver/i, ShieldCheck],
  [/rejuvenat|nourish/i, Leaf],
];

const POOL: LucideIcon[] = [Leaf, Sparkles, ShieldCheck, HeartPulse, Activity, Droplets, Flame, Zap, Flower2, Moon, Brain, Scale];

/** A 1–2 word title for a highlight (its own label if it has one, otherwise by topic) plus the sentence as its description. */
function highlightParts(raw: string) {
  const t = raw.replace(/^\*\s*/, "").replace(/::/g, ":").replace(/\s+/g, " ").trim();
  const m = t.match(/^([^:.]{2,40}):\s*(.*)$/);
  if (m) {
    const words = m[1].trim().split(" ");
    return { title: words.slice(-2).join(" "), desc: m[2].trim() };
  }
  const l = t.toLowerCase();
  let title: string;
  if (/follow/.test(l)) title = "Follow-up";
  else if (/treatments? plan/.test(l)) title = "Treatment Plan";
  else if (/therapeutic procedures/.test(l)) title = "Therapies";
  else if (/prescription|medicin/.test(l)) title = "Medicines";
  else if (/yoga/.test(l)) title = "Diet & Yoga";
  else if (/diet/.test(l)) title = "Diet Counselling";
  else if (/test|investigation|profile/.test(l)) title = "Investigations";
  else if (/consult/.test(l)) title = "Consultation";
  else title = t.split(" ").slice(0, 2).join(" ");
  return { title, desc: t.split(" ").length > 2 ? t : "" };
}

/** Highlights as an open grid (no cards): an icon and its step number on top, then the text. */
function Steps({ items }: { items: string[] }) {
  const icons = assignIcons(items, HIGHLIGHT_ICONS, POOL);
  return (
    <ol className="mt-2 grid gap-x-10 gap-y-7 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3">
      {items.map((t, i) => {
        const Icon = icons[i];
        return (
          <li key={t}>
            <Reveal delay={i * 60}>
              {/* phones: the icon sits beside the text; from tablets up it sits above it */}
              <div className="flex items-start gap-4 sm:block">
                <Icon aria-hidden className="size-10 shrink-0 text-gold-500" strokeWidth={1.4} />
                {(() => {
                  const { title, desc } = highlightParts(t);
                  return (
                    <div className="min-w-0">
                      <p className="text-[0.9375rem] font-semibold leading-snug text-forest-900 sm:mt-4 sm:text-base">{title}</p>
                      {desc && <p className="mt-1 line-clamp-2 text-[0.9375rem] leading-relaxed text-forest-900/80 sm:text-base">{desc}</p>}
                    </div>
                  );
                })()}
              </div>
            </Reveal>
          </li>
        );
      })}
    </ol>
  );
}

/** Benefits as an open grid (no cards): an icon on top, then the text. */
function Benefits({ items }: { items: string[] }) {
  const icons = assignIcons(items, BENEFIT_ICONS, POOL);
  return (
    <Stagger as="ul" gap={0.06} className="mt-6 grid gap-x-10 gap-y-8 sm:gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((t, i) => {
        const Icon = icons[i];
        return (
          <StaggerItem as="li" key={t} y={24} className="flex items-center gap-5">
            <span className="grid size-14 shrink-0 place-items-center">
              <Icon aria-hidden className="size-12 text-gold-500" strokeWidth={1.3} />
            </span>
            <p className="text-[0.9375rem] leading-relaxed text-forest-900/90 sm:text-base">{t}</p>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

const isHighlightsHeading = (q: string) => /consultation include/i.test(q);
const isBenefitsHeading = (q: string) => /benefits/i.test(q);
const isFeatured = (heading: string) => heading !== "" && (isHighlightsHeading(heading) || isBenefitsHeading(heading));

/** Highlights / benefits as their own section (not an accordion): centred title with a gold rule, then the open grid. */
function Featured({ heading, items, paragraphs, image }: { heading: string; items: string[]; paragraphs: string[]; image?: string }) {
  return (
    <section className={cn("relative isolate overflow-clip", image ? "py-10 sm:py-20" : "pb-9 sm:pb-12 pt-8")}>
      {/* optional pinned photo (parallax on desktop, plain on touch and reduced motion) under a pale wash */}
      {image && (
        <>
          <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" style={{ backgroundImage: `url('${image}')` }} />
          <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/92" />
        </>
      )}
      <Container>
        <Reveal>
          <h2 className="text-balance text-center font-display text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl">{heading}</h2>
        </Reveal>
        <div className="mt-8 sm:mt-16">
          {isHighlightsHeading(heading) ? <Steps items={items} /> : <Benefits items={items} />}
        </div>
        {paragraphs.length > 0 && (
          <div className="mx-auto mt-7 sm:mt-10 max-w-3xl space-y-4 text-center">
            {paragraphs.map((t) => (
              <p key={t.slice(0, 40)} className="text-[0.9375rem] leading-[1.85] text-forest-900/85 sm:text-base">{emphasise(t)}</p>
            ))}
          </div>
        )}
      </Container>
    </section>
  );
}

/** A small table under an answer: a header row, then striped rows. It scrolls sideways if a phone is too narrow for it. */
function DataTable({ table }: { table: NonNullable<SpecialitySection["table"]> }) {
  return (
    <div className="mt-5 max-w-3xl overflow-x-auto rounded-xl border border-forest-900/15 bg-white">
      <table className="w-full table-fixed border-collapse text-left text-[0.9375rem] text-forest-900 sm:text-base">
        <thead>
          <tr className="bg-sage-100">
            {table.head.map((h) => (
              <th key={h} scope="col" className="border-b border-forest-900/15 px-4 py-3 font-semibold [&:not(:first-child)]:border-l sm:px-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r} className="odd:bg-ivory/60">
              {row.map((cell, c) => (
                <td key={c} className="border-forest-900/10 px-4 py-3 align-top leading-relaxed [&:not(:first-child)]:border-l sm:px-5 [tr:not(:last-child)>&]:border-b">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A bullet list under an answer: a green dot per line, and a bold label when the line starts with "Label:". */
function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 space-y-3">
      {items.map((t) => {
        const i = t.indexOf(":");
        // a label is a short lead-in, not a sentence that happens to hold a colon
        const label = i > 0 && i < 60 && i < t.length - 1 ? t.slice(0, i) : null;
        const body = label ? t.slice(i + 1).trim() : t;
        return (
          <li key={t} className="flex gap-3 text-[0.9375rem] leading-relaxed text-forest-900/90 sm:text-base">
            <span aria-hidden className="mt-2.5 size-2 shrink-0 rounded-full bg-gold-500" />
            <span>
              {label && <strong className="font-semibold text-forest-900">{label}:</strong>}
              {label ? " " : ""}
              {body}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Speciality page, laid out like the condition pages: banner with the booking card on it, numbers, the intro,
 * the doctors who treat it, the highlights as steps, benefits as tiles, the rest of the original page, the BMI check
 * (weight management), the videos and the other specialities. All copy is the original site's.
 */
export function SpecialityPageView({ page: p }: { page: SpecialityPage }) {
  // closing copy: the paragraphs under Highlights / Benefits, plus any invitation line elsewhere (short labels are left out)
  const closing = p.sections.flatMap((sec) =>
    sec.paragraphs.filter((t) => t.length > 30 && (isFeatured(sec.heading) || CLOSING.test(t))),
  );
  const others = specialities.filter((s) => s.href !== `/${p.slug}`);
  const team = treatingDoctors(p.slug);
  const isWeight = p.slug === "weight-management";

  // closing call to action: text on the left, Book now on the right (dark green band)
  const band = closing.length > 0 ? (
    <section key="closing-cta" className="pb-4 pt-9 sm:pt-16">
      <Container>
        <div className="grid items-center gap-6 rounded-3xl bg-forest-900 px-6 py-8 sm:px-10 sm:py-10 lg:grid-cols-[1fr_auto] lg:gap-16">
          {/* two lines at most: the first closing line only */}
          <p className="line-clamp-2 text-[0.9375rem] leading-[1.85] text-ivory/90 sm:text-lg">{closing[0]}</p>
          <div className="flex">
            <CtaLink href={`${bookingHref}?from=speciality`}>Book now</CtaLink>
          </div>
        </div>
      </Container>
    </section>
  ) : null;
  return (
    <>
      {/* banner: photo with the title and the two buttons; on phones a booking card sits below it */}
      <section className="relative isolate overflow-hidden bg-ivory lg:bg-forest-950">
        <div aria-hidden className="absolute inset-0 -z-20 overflow-hidden">
          {/* the photos keep their subject in the upper half, so the crop is anchored above the middle */}
          <Image src={p.image} alt="" fill priority sizes="100vw" className="object-cover object-[60%_28%]" />
        </div>
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-ivory/20 via-ivory/90 to-ivory lg:hidden" />
        <span aria-hidden className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-forest-950/95 via-forest-950/75 via-50% to-forest-950/30 lg:block" />
        <Container className="grid gap-6 pb-12 sm:pb-20 pt-11 sm:pt-20 lg:min-h-[max(24rem,min(26.67vw,70svh))] lg:items-center lg:pb-24 lg:pt-20">
          <div className="flex max-w-xl flex-col gap-5">
            <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-forest-900/70 lg:text-white/75">
              <Link href="/" className="hover:text-gold-700">Home</Link> <span aria-hidden>/</span> <span className="text-forest-900 lg:text-white">{p.title}</span>
            </nav>
            <h1 className="text-balance font-display text-[2.1rem] font-semibold leading-[1.08] sm:leading-[1.05] text-forest-950 sm:text-7xl lg:text-white">{p.title}</h1>
            <p className="text-base leading-relaxed text-ink-soft sm:text-lg lg:text-white/90">{p.subtitle}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <CtaLink href={`${bookingHref}?from=speciality`}>Book an appointment</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" className="lg:border-white/40 lg:text-white lg:hover:bg-white lg:hover:text-forest-950">Call {site.phone.consult}</CtaLink>
            </div>
          </div>
        </Container>
      </section>

      <section className="relative z-10 bg-sage/25 py-8 sm:py-14 lg:-mt-20 lg:bg-transparent">
        <Container>
          <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-forest-900/10 bg-sage-100 shadow-soft sm:grid-cols-4 sm:rounded-3xl">
            {trustStats.map((s, i) => (
              <div key={s.label} className={cn("border-forest-900/10 px-3 py-4 text-center sm:px-4 sm:py-6", i % 2 === 1 && "border-l", i >= 2 && "border-t", i > 0 ? "sm:border-l sm:border-t-0" : "sm:border-l-0")}>
                <dd className="font-sans text-2xl font-semibold leading-none tabular-nums text-forest-950 sm:text-3xl lg:text-[1.7rem] xl:text-3xl">
                  <CountUp value={s.value} suffix={s.suffix} duration={1400} />
                </dd>
                <dt className="mt-1.5 text-[11px] font-medium leading-tight text-ink-soft sm:text-sm">{s.label}</dt>
              </div>
            ))}
          </dl>
        </Container>
      </section>

      {/* phones: the booking card below the banner */}
      <section className="bg-ivory py-8 sm:py-10 lg:hidden">
        <Container className="max-w-xl">
          <BookConsultationCard variant="solid" from="speciality" />
        </Container>
      </section>

      {/* the overview as plain questions and answers at the page width (bullets stay with their paragraph) */}
      {p.sections.filter((sec) => sec.heading === "" && sec.questions).map((sec) => {
        const budget = Math.round(sec.paragraphs.join(" ").split(" ").length * 0.2);
        const segs = boldBudget(sec.paragraphs, budget);
        const at = sec.itemsAt ?? sec.paragraphs.length - 1;
        return (
          <section key="overview" className="py-4">
            <Container>
              <div className="space-y-8 sm:space-y-12">
                {sec.paragraphs.map((_, j) => (
                  <Reveal key={`${j}-${sec.questions![j]}`}>
                    {j > 0 && <h3 className="font-display text-xl font-medium leading-tight text-forest-900 sm:text-2xl">{sec.questions![j]}</h3>}
                    <p className={cn(j > 0 && "mt-4", "text-[0.9375rem] leading-[1.85] text-forest-900/85 sm:text-base")}>
                      {segs[j].bold && <strong className="font-semibold text-forest-900">{emphasise(segs[j].bold)} </strong>}
                      {emphasise(segs[j].rest)}
                    </p>
                    {j === at && sec.items.length > 0 && <Bullets items={sec.items} />}
                  </Reveal>
                ))}
              </div>
            </Container>
          </section>
        );
      })}

      {/* the other sections as plain questions and answers too: the heading, then its text and bullet points */}
      {p.sections.some((sec) => !(sec.heading === "" && sec.questions) && !isFeatured(sec.heading)) && (
        <section className="py-4">
          <Container>
            <div className="space-y-8 sm:space-y-12 pt-8">
              {p.sections.map((sec, i) => {
                const isIntro = sec.heading === "";
                if ((isIntro && sec.questions) || isFeatured(sec.heading)) return null;
                const question = isIntro ? `What is ${p.title}?` : sec.heading;
                const paragraphs = sec.paragraphs.filter((t) => !CLOSING.test(t));
                // a section that is only a run of short lines (a table from the original page) reads as a list
                const asList = sec.items.length === 0 && paragraphs.length > 2 && paragraphs.every((t) => t.length < 80);
                const bullets = asList ? paragraphs : sec.items;
                // a line that introduces the list ("...includes:") stays above it; the rest follows the list
                const lead = asList ? [] : paragraphs.filter((t) => /:\s*$/.test(t));
                const rest = asList ? [] : paragraphs.filter((t) => !/:\s*$/.test(t));
                return (
                  <Reveal key={question + i}>
                    <h3 className="font-display text-xl font-medium leading-tight text-forest-900 sm:text-2xl">{question}</h3>
                    {lead.map((t) => (
                      <p key={t.slice(0, 40)} className="mt-4 text-[0.9375rem] leading-[1.85] text-forest-900/85 sm:text-base">{emphasise(t)}</p>
                    ))}
                    {bullets.length > 0 && <Bullets items={bullets} />}
                    {sec.table && <DataTable table={sec.table} />}
                    {rest.map((t) => (
                      <p key={t.slice(0, 40)} className="mt-4 text-[0.9375rem] leading-[1.85] text-forest-900/85 sm:text-base">{emphasise(t)}</p>
                    ))}
                  </Reveal>
                );
              })}
            </div>
          </Container>
        </section>
      )}

      {/* picture cards after the questions (piles: the three treatments) */}
      {p.cards && p.cards.length > 0 && (
        <section className="pb-4 pt-8">
          <Container>
            <ul className="grid gap-4 sm:grid-cols-3 sm:gap-6">
              {p.cards.map((c) => (
                <li key={c.title} className="flex flex-col items-center gap-4 rounded-xl border border-forest-900/15 bg-white p-5 text-center">
                  <Image src={c.image} alt="" width={250} height={208} sizes="250px" className="h-auto w-full max-w-[250px] rounded-xl" />
                  <span className="font-display text-xl font-semibold text-forest-900 sm:text-2xl">{c.title}</span>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {/* the conditions treated under this speciality, as small icon cards */}
      <SpecialityConditions slug={p.slug} title={p.title} groups={specialityConditions[p.slug] ?? []} />

      {(() => {
        const featured = p.sections.filter((sec) => isFeatured(sec.heading));
        const firstBenefits = featured.findIndex((sec) => isBenefitsHeading(sec.heading));
        const at = firstBenefits === -1 ? featured.length : firstBenefits;
        return (
          <>
            {featured.slice(0, at).map((sec) => (
              <Featured key={sec.heading} heading={sec.heading} items={sec.items} paragraphs={[]} image="/images/quality.webp" />
            ))}
            {band}
            {featured.slice(at).map((sec) => (
              <Featured key={sec.heading} heading={sec.heading} items={sec.items} paragraphs={[]} />
            ))}
          </>
        );
      })()}

      {/* the doctors who treat it */}
      {team.length > 0 && (
        <section className="relative isolate overflow-hidden bg-sage/25 pb-8 pt-10 sm:pb-12 sm:pt-20">
          <Container>
            <Reveal>
              <SectionTitle>Doctors who treat {p.title.toLowerCase()}</SectionTitle>
            </Reveal>
            {/* the whole panel in one row that scrolls, small cards */}
            <div className="mt-4">
              <DoctorsRow doctors={team} compact />
            </div>
          </Container>
        </section>
      )}

      {isWeight && (
        <section className="pt-8 sm:pt-14">
          <Container>
            <BmiCalculator />
          </Container>
        </section>
      )}

      {p.videos.length > 0 && (
        <section className="pb-10 pt-10 sm:pb-20 sm:pt-20">
          <Container>
            <Reveal>
              <SectionTitle>Video Testimonials</SectionTitle>
              <div className="-mt-11 sm:-mt-12">
                <VideoTestimonials ids={p.videos} />
              </div>
            </Reveal>
          </Container>
        </section>
      )}

      {/* the other specialities: white cards with an icon each, over a faded photo (pinned on desktop) */}
      <section className="relative isolate overflow-clip py-10 sm:py-20">
        <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center" style={{ backgroundImage: "url('/images/experience.webp')" }} />
        <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/70" />
        <Container>
          <Reveal><SectionTitle>Explore other specialities</SectionTitle></Reveal>
          <Stagger as="ul" gap={0.05} className="mt-10 sm:mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((s) => (
              <StaggerItem as="li" key={s.href} y={20}>
                <Link href={s.href} className="group flex h-full cursor-pointer items-center gap-4 rounded-2xl bg-white p-5 shadow-soft ring-1 ring-forest-900/5 transition-[translate,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-lift">
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sage-100 text-forest-900 ring-1 ring-gold-500/40 transition-colors duration-500 group-hover:bg-sage">
                    {SPEC_ICON[s.href.slice(1)]}
                  </span>
                  <span className="min-w-0 flex-1 font-display text-lg font-semibold leading-tight text-forest-900">{s.title}</span>
                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-forest-900 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </section>
    </>
  );
}
