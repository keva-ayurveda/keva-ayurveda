import { Award, Check, GraduationCap, MapPin, Quote } from "lucide-react";
import { FaqList } from "@/components/faq/faq-list";
import { pickIcons, TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { SectionTitle } from "@/components/ui/section-title";
import type { DoctorProfile } from "@/content/doctor-profiles";
import { bookingHref, site, tel } from "@/content/site";
import { cn } from "@/lib/cn";
import { itemOf } from "@/lib/disease-layout";
import type { Doctor } from "@/types";

/*
 * The long part of a doctor's page (/doctors/<slug>), under the photo and introduction: qualifications and awards,
 * areas of expertise, treatment approach, why consult, patient reviews, where to consult, questions, booking card.
 * Every doctor's page uses the same layout for the same section, and two neighbouring sections never look alike:
 * the background alternates and each section has its own list style. Server-rendered.
 */

/** The thin bar under a centred heading, as on the disease and treatment pages. */
const Rule = () => <span aria-hidden className="mx-auto mt-4 block h-1 w-16 rounded-full bg-gold-500" />;

const lead = "mx-auto mt-6 max-w-3xl text-center text-base leading-relaxed text-forest-900/85 sm:text-lg";

/** "Name: text" shows the name in bold; a plain line stays as it is. */
function Named({ text }: { text: string }) {
  const x = itemOf(text);
  if (!x.text) return <>{text}</>;
  return (
    <>
      <strong className="font-semibold text-forest-900">{x.title}:</strong> {x.text}
    </>
  );
}

/** Qualifications as a light card; awards, when the doctor has any, as a dark card beside it. */
function Credentials({ profile: p }: { profile: DoctorProfile }) {
  return (
    <div className={cn("grid gap-6", p.awards && "lg:grid-cols-2")}>
      <div className="rounded-3xl border border-forest-900/10 bg-white/75 p-6 shadow-soft sm:p-8">
        <h2 className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">{p.credentials.title}</h2>
        {p.credentials.intro && <p className="mt-3 text-base leading-relaxed text-ink-soft">{p.credentials.intro}</p>}
        <ul className={cn("mt-6 grid gap-x-10 gap-y-5", !p.awards && "sm:grid-cols-2")}>
          {p.credentials.items.map((raw) => {
            const x = itemOf(raw);
            return (
              <li key={raw} className="flex gap-4">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sage/60 text-forest-900">
                  <GraduationCap className="size-5" strokeWidth={1.6} />
                </span>
                <p className="text-[15px] leading-relaxed text-forest-900/90 sm:text-base">
                  {x.text ? (
                    <>
                      <strong className="block text-xs font-semibold uppercase tracking-[0.14em] text-gold-700">{x.title}</strong>
                      {x.text}
                    </>
                  ) : (
                    raw
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      </div>

      {p.awards && (
        <div className="rounded-3xl bg-forest-900 p-6 text-ivory sm:p-8">
          <h2 className="font-display text-2xl font-semibold leading-tight text-ivory sm:text-3xl">{p.awards.title}</h2>
          {p.awards.intro && <p className="mt-3 text-base leading-relaxed text-ivory/80">{p.awards.intro}</p>}
          <ul className="mt-6 space-y-5">
            {p.awards.items.map((raw) => {
              const x = itemOf(raw);
              return (
                <li key={raw} className="flex gap-4">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                    <Award className="size-5" strokeWidth={1.6} />
                  </span>
                  <p className="text-[15px] leading-relaxed text-ivory/85 sm:text-base">
                    {x.text ? (
                      <>
                        <strong className="block font-semibold text-ivory">{x.title}</strong>
                        {x.text}
                      </>
                    ) : (
                      raw
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Areas of expertise: one card per group, each with its own line drawing, a line of text and a ticked list. */
function Expertise({ profile: p }: { profile: DoctorProfile }) {
  const groups = p.expertise.groups;
  const icons = pickIcons(groups.map((g) => ({ title: g.title })));
  return (
    <>
      <SectionTitle className="sm:text-3xl lg:text-4xl">{p.expertise.title}</SectionTitle>
      <Rule />
      {p.expertise.intro && <p className={lead}>{p.expertise.intro}</p>}
      <ul className={cn("mt-10 grid gap-5 sm:mt-12 md:grid-cols-2", groups.length % 3 === 0 && "xl:grid-cols-3")}>
        {groups.map((g, i) => (
          <li key={g.title} className="flex flex-col rounded-3xl border border-forest-900/10 bg-white/80 p-6 shadow-soft sm:p-7">
            <div className="flex items-center gap-4">
              <TreatmentIcon icon={icons[i]} />
              <h3 className="font-display text-xl font-semibold leading-snug text-forest-900">{g.title}</h3>
            </div>
            {g.text && <p className="mt-4 text-[15px] leading-relaxed text-ink-soft sm:text-base">{g.text}</p>}
            {g.items && (
              <ul className="mt-4 space-y-2.5">
                {g.items.map((it) => (
                  <li key={it} className="flex gap-3 text-[15px] leading-relaxed text-forest-900/90">
                    <span aria-hidden className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                      <Check className="size-3" strokeWidth={2.4} />
                    </span>
                    <span>
                      <Named text={it} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The treatment approach as numbered steps. */
function Approach({ approach: a }: { approach: NonNullable<DoctorProfile["approach"]> }) {
  return (
    <>
      <SectionTitle className="sm:text-3xl lg:text-4xl">{a.title}</SectionTitle>
      <Rule />
      {a.intro?.map((t) => (
        <p key={t.slice(0, 40)} className={lead}>
          {t}
        </p>
      ))}
      <ol className={cn("mt-10 grid gap-x-10 gap-y-10 sm:mt-12 sm:grid-cols-2", a.items.length > 2 && "lg:grid-cols-3")}>
        {a.items.map((raw, i) => {
          const x = itemOf(raw);
          return (
            <li key={raw} className="border-t-2 border-gold-500/50 pt-5">
              <span aria-hidden className="font-display text-3xl font-semibold leading-none text-gold-700">{String(i + 1).padStart(2, "0")}</span>
              {x.text ? (
                <>
                  <h3 className="mt-3 text-lg font-semibold leading-snug text-forest-900">{x.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{x.text}</p>
                </>
              ) : (
                <p className="mt-3 text-base leading-relaxed text-forest-900">{raw}</p>
              )}
            </li>
          );
        })}
      </ol>
      {a.outro && <p className={cn(lead, "mt-10")}>{a.outro}</p>}
    </>
  );
}

/** Why consult this doctor: the reasons in words on the left, the list (when there is one) as tiles on the right. */
function Why({ why: w }: { why: NonNullable<DoctorProfile["why"]> }) {
  return (
    <div className={cn("grid gap-8 lg:gap-14", w.items ? "lg:grid-cols-[5fr_6fr]" : "mx-auto max-w-4xl")}>
      <div className={cn(!w.items && "text-center")}>
        <h2 className="font-display text-[1.5rem] font-semibold leading-tight text-forest-900 sm:text-3xl lg:text-4xl">{w.title}</h2>
        <span aria-hidden className={cn("mt-4 block h-1 w-16 rounded-full bg-gold-500", !w.items && "mx-auto")} />
        <div className="mt-6 space-y-4">
          {w.paragraphs.map((t) => (
            <p key={t.slice(0, 40)} className="text-base leading-relaxed text-forest-900/85 sm:text-lg">
              {t}
            </p>
          ))}
        </div>
      </div>
      {w.items && (
        <ul className="grid content-start gap-3">
          {w.items.map((it) => (
            <li key={it} className="flex gap-3 rounded-2xl border border-forest-900/10 bg-white/80 p-4 text-[15px] leading-relaxed text-forest-900/90 sm:text-base">
              <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
                <Check className="size-3.5" strokeWidth={2.2} />
              </span>
              <span>
                <Named text={it} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What patients say: quote cards. */
function Reviews({ reviews }: { reviews: NonNullable<DoctorProfile["reviews"]> }) {
  return (
    <>
      <SectionTitle className="sm:text-3xl lg:text-4xl">What Patients Say</SectionTitle>
      <Rule />
      <ul className={cn("mt-10 grid gap-5 sm:mt-12", reviews.length > 2 ? "lg:grid-cols-3" : "md:grid-cols-2")}>
        {reviews.map((r) => (
          <li key={r.text.slice(0, 40)} className="grid">
            <figure className="flex flex-col rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-7">
              <Quote aria-hidden className="size-8 text-gold-500" strokeWidth={1.4} />
              <blockquote className="mt-4 text-[15px] leading-relaxed text-forest-900/90 sm:text-base">{r.text}</blockquote>
              <figcaption className="mt-auto pt-5 text-sm font-semibold text-forest-900">{r.by}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where to consult: the clinics as pins, then the short facts. */
function Visit({ visit: v }: { visit: DoctorProfile["visit"] }) {
  return (
    <div className="rounded-3xl border border-forest-900/10 bg-gradient-to-br from-sage-100/70 via-ivory to-ivory p-6 shadow-soft sm:p-10">
      <h2 className="font-display text-[1.5rem] font-semibold leading-tight text-forest-900 sm:text-3xl">{v.title}</h2>
      {v.text && <p className="mt-3 max-w-3xl text-base leading-relaxed text-forest-900/85 sm:text-lg">{v.text}</p>}
      {v.locations && (
        <ul className="mt-6 flex flex-wrap gap-3">
          {v.locations.map((l) => (
            <li key={l} className="inline-flex items-center gap-2 rounded-full border border-forest-900/15 bg-white/80 px-4 py-2 text-sm font-medium text-forest-900 sm:text-base">
              <MapPin aria-hidden className="size-4 text-gold-700" strokeWidth={1.8} />
              {l}
            </li>
          ))}
        </ul>
      )}
      {v.facts && (
        <ul className={cn("mt-6 grid gap-x-10 gap-y-3 border-t border-forest-900/10 pt-6", v.facts.length > 1 && "sm:grid-cols-2")}>
          {v.facts.map((f) => (
            <li key={f} className="text-[15px] leading-relaxed text-forest-900/90 sm:text-base">
              <Named text={f} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The closing booking card: the dark band used on the disease pages, with this doctor's own closing line. */
function Booking({ cta }: { cta: DoctorProfile["cta"] }) {
  return (
    <div className="grid items-center gap-6 rounded-3xl bg-forest-900 px-6 py-8 sm:px-10 sm:py-10 lg:grid-cols-[1fr_auto] lg:gap-16">
      <div>
        <h2 className="font-display text-2xl font-semibold leading-tight text-ivory sm:text-3xl">{cta.title}</h2>
        {cta.text && <p className="mt-3 text-[15px] leading-[1.85] text-ivory/85 sm:text-lg">{cta.text}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <CtaLink href={`${bookingHref}?from=doctor`}>Book now</CtaLink>
        <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false} className="border-ivory/40 text-ivory hover:border-sage">
          Call {site.phone.consult}
        </CtaLink>
      </div>
    </div>
  );
}

export function DoctorProfileSections({ doctor: d, profile: p }: { doctor: Doctor; profile: DoctorProfile }) {
  const sections: { key: string; node: React.ReactNode }[] = [
    { key: "credentials", node: <Credentials profile={p} /> },
    { key: "expertise", node: <Expertise profile={p} /> },
    ...(p.approach ? [{ key: "approach", node: <Approach approach={p.approach} /> }] : []),
    ...(p.why ? [{ key: "why", node: <Why why={p.why} /> }] : []),
    ...(p.reviews?.length ? [{ key: "reviews", node: <Reviews reviews={p.reviews} /> }] : []),
    { key: "visit", node: <Visit visit={p.visit} /> },
    {
      key: "faqs",
      node: (
        <>
          <SectionTitle className="sm:text-3xl lg:text-4xl">Frequently Asked Questions</SectionTitle>
          <Rule />
          <FaqList faqs={p.faqs} name={`faq-${d.slug}`} numbered className="mx-auto mt-10 max-w-3xl" />
        </>
      ),
    },
    { key: "booking", node: <Booking cta={p.cta} /> },
  ];
  return (
    <>
      {sections.map((s, i) => (
        // every second section sits on a soft green band, so neighbours never share a background
        <section key={s.key} className={cn("py-12 sm:py-16", i % 2 === 1 && "bg-sage/25")}>
          <Container>{s.node}</Container>
        </section>
      ))}
    </>
  );
}
