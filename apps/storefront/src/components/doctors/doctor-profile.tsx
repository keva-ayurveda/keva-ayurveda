import { Award, Check, GraduationCap, MapPin, Quote } from "lucide-react";
import { FaqList } from "@/components/faq/faq-list";
import { pickIcons, TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { DeferredBackdrop } from "@/components/ui/deferred-backdrop";
import type { DoctorProfile } from "@/content/doctor-profiles";
import { cn } from "@/lib/cn";
import { itemOf } from "@/lib/disease-layout";
import type { Doctor } from "@/types";

/*
 * The long part of a doctor's page (/doctors/<slug>), under the photo and introduction: qualifications and awards,
 * areas of expertise, treatment approach, why consult, patient reviews, where to consult, questions, booking card.
 * Every doctor's page uses the same layout for the same section, and two neighbouring sections never look alike:
 * the background alternates and each section has its own list style. Server-rendered.
 *
 * Type follows the treatment pages: one size and weight for every section heading (`h2`), one for the headings
 * inside a section (`h3`) and one for running text (`body`). Icons are plain line drawings, with no dot behind them.
 */

export const h2 = "text-balance font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl";
const h3 = "text-base font-semibold leading-snug text-forest-900 sm:text-lg";
export const body = "text-[0.9375rem] font-light leading-relaxed text-forest-900/85 sm:text-base";
const lead = cn(body, "mx-auto mt-5 max-w-3xl text-center");

/** The photo behind "why consult": Keva-style treatment room, pinned on desktop so the section slides over it. */
const WHY_BACKDROP = "/treatments/hero/abhyangam-swedam.webp";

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
        <h2 className={h2}>{p.credentials.title}</h2>
        {p.credentials.intro && <p className={cn(body, "mt-3")}>{p.credentials.intro}</p>}
        <ul className={cn("mt-6 grid gap-x-10 gap-y-5", !p.awards && "sm:grid-cols-2")}>
          {p.credentials.items.map((raw) => {
            const x = itemOf(raw);
            return (
              <li key={raw} className="flex gap-4">
                <GraduationCap aria-hidden className="mt-0.5 size-7 shrink-0 text-forest-900" strokeWidth={1.4} />
                <p className={body}>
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
          <h2 className={cn(h2, "text-ivory")}>{p.awards.title}</h2>
          {p.awards.intro && <p className={cn(body, "mt-3 text-ivory/80")}>{p.awards.intro}</p>}
          <ul className="mt-6 space-y-5">
            {p.awards.items.map((raw) => {
              const x = itemOf(raw);
              return (
                <li key={raw} className="flex gap-4">
                  <Award aria-hidden className="mt-0.5 size-7 shrink-0 text-sage" strokeWidth={1.4} />
                  <p className={cn(body, "text-ivory/85")}>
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
      <h2 className={cn(h2, "text-center")}>{p.expertise.title}</h2>
      {p.expertise.intro && <p className={lead}>{p.expertise.intro}</p>}
      <ul className={cn("mt-8 grid gap-5 sm:mt-10 md:grid-cols-2", groups.length % 3 === 0 && "xl:grid-cols-3")}>
        {groups.map((g, i) => (
          <li key={g.title} className="flex flex-col rounded-3xl border border-forest-900/10 bg-white/80 p-6 shadow-soft sm:p-7">
            <div className="flex items-center gap-4">
              <TreatmentIcon icon={icons[i]} plain />
              <h3 className={h3}>{g.title}</h3>
            </div>
            {g.text && <p className={cn(body, "mt-4")}>{g.text}</p>}
            {g.items && (
              <ul className="mt-4 space-y-2.5">
                {g.items.map((it) => (
                  <li key={it} className={cn(body, "flex gap-3")}>
                    <Check aria-hidden className="mt-1 size-4 shrink-0 text-gold-700" strokeWidth={2.2} />
                    <span>
                      <Named text={it} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {g.note && <p className={cn(body, "mt-4")}>{g.note}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The treatment approach: one tile per step, each with its own line drawing. */
function Approach({ approach: a }: { approach: NonNullable<DoctorProfile["approach"]> }) {
  const steps = a.items.map((raw) => ({ raw, ...itemOf(raw) }));
  const icons = pickIcons(steps.map((x) => ({ title: x.title, text: x.text })));
  return (
    <>
      <h2 className={cn(h2, "text-center")}>{a.title}</h2>
      {a.intro?.map((t) => (
        <p key={t.slice(0, 40)} className={lead}>
          {t}
        </p>
      ))}
      <ul className={cn("mt-8 grid gap-x-10 gap-y-8 sm:mt-10 sm:grid-cols-2", steps.length > 2 && "lg:grid-cols-3")}>
        {steps.map((x, i) => (
          <li key={x.raw} className="flex gap-4">
            <TreatmentIcon icon={icons[i]} plain />
            {x.text ? (
              <div>
                <h3 className={h3}>{x.title}</h3>
                <p className={cn(body, "mt-1.5")}>{x.text}</p>
              </div>
            ) : (
              <p className={cn(body, "self-center")}>{x.raw}</p>
            )}
          </li>
        ))}
      </ul>
      {a.outro && <p className={cn(lead, "mt-8 sm:mt-10")}>{a.outro}</p>}
    </>
  );
}

/**
 * Why consult this doctor: the reasons in words on the left, the list (when there is one) as tiles on the right,
 * over a photo under a dark wash. The photo is pinned on desktop (parallax) and scrolls normally on touch screens
 * and for anyone who asked for reduced motion.
 */
function Why({ why: w }: { why: NonNullable<DoctorProfile["why"]> }) {
  return (
    <section className="relative isolate overflow-clip bg-forest-950 py-10 sm:py-20">
      <DeferredBackdrop src={WHY_BACKDROP} className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-forest-950/70" />
      <Container>
        <div className={cn("grid gap-8 lg:gap-14", w.items ? "lg:grid-cols-[5fr_6fr]" : "mx-auto max-w-4xl")}>
          <div className={cn(!w.items && "text-center")}>
            <h2 className={cn(h2, "text-ivory")}>{w.title}</h2>
            <div className="mt-5 space-y-4">
              {w.paragraphs.map((t) => (
                <p key={t.slice(0, 40)} className={cn(body, "text-ivory/90")}>
                  {t}
                </p>
              ))}
            </div>
          </div>
          {w.items && (
            <ul className="grid content-start gap-3">
              {w.items.map((it) => (
                <li key={it} className={cn(body, "flex gap-3 rounded-2xl bg-ivory/95 p-4")}>
                  <Check aria-hidden className="mt-1 size-4 shrink-0 text-gold-700" strokeWidth={2.2} />
                  <span>
                    <Named text={it} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Container>
    </section>
  );
}

/** What patients say: quote cards. */
function Reviews({ reviews }: { reviews: NonNullable<DoctorProfile["reviews"]> }) {
  return (
    <>
      <h2 className={cn(h2, "text-center")}>What Patients Say</h2>
      <ul className={cn("mt-8 grid gap-5 sm:mt-10", reviews.length > 2 ? "lg:grid-cols-3" : "md:grid-cols-2")}>
        {reviews.map((r) => (
          <li key={r.text.slice(0, 40)} className="grid">
            <figure className="flex flex-col rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-7">
              <Quote aria-hidden className="size-8 text-gold-500" strokeWidth={1.4} />
              <blockquote className={cn(body, "mt-4")}>{r.text}</blockquote>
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
      <h2 className={h2}>{v.title}</h2>
      {v.text && <p className={cn(body, "mt-3 max-w-3xl")}>{v.text}</p>}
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
            <li key={f} className={body}>
              <Named text={f} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DoctorProfileSections({ doctor: d, profile: p }: { doctor: Doctor; profile: DoctorProfile }) {
  // `bleed` sections bring their own full-width background; the rest alternate between plain and a soft green band
  const sections: { key: string; node: React.ReactNode; bleed?: boolean }[] = [
    { key: "credentials", node: <Credentials profile={p} /> },
    { key: "expertise", node: <Expertise profile={p} /> },
    ...(p.approach ? [{ key: "approach", node: <Approach approach={p.approach} /> }] : []),
    ...(p.why ? [{ key: "why", node: <Why why={p.why} />, bleed: true }] : []),
    ...(p.reviews?.length ? [{ key: "reviews", node: <Reviews reviews={p.reviews} /> }] : []),
    { key: "visit", node: <Visit visit={p.visit} /> },
    {
      key: "faqs",
      node: (
        <>
          <h2 className={cn(h2, "text-center")}>Frequently Asked Questions</h2>
          <FaqList faqs={p.faqs} name={`faq-${d.slug}`} numbered className="mx-auto mt-8 max-w-3xl sm:mt-10" />
        </>
      ),
    },
  ];
  let band = false;
  return (
    <>
      {sections.map((s) => {
        if (s.bleed) {
          band = false;
          return <div key={s.key}>{s.node}</div>;
        }
        band = !band;
        return (
          <section key={s.key} className={cn("py-9 sm:py-16", !band && "bg-sage/25")}>
            <Container>{s.node}</Container>
          </section>
        );
      })}
    </>
  );
}
