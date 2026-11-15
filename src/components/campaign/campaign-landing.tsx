import Image from "next/image";
import {
  Activity,
  Bone,
  Beef,
  Droplet,
  Droplets,
  Flame,
  GlassWater,
  Hand,
  HandHeart,
  Leaf,
  Pill,
  Scale,
  Sprout,
  Thermometer,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { BookForm } from "@/components/sections/home/book-form";
import { DoctorPopCard } from "@/components/doctors/doctor-pop-card";
import { Reveal, Stagger, StaggerItem } from "@/components/ui/reveal";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { ctaHref, site, tel } from "@/content/site";
import { campaignData, type CampaignPage, type CampaignSection } from "@/content/campaigns";
import { cn } from "@/lib/cn";

/** An icon for each card, matched on its label (Leaf when nothing matches). Stored as elements so no component is chosen during render. */
const ic = (I: LucideIcon) => <I aria-hidden className="size-6" strokeWidth={1.5} />;
const ICONS: Record<string, React.ReactNode> = {
  Fever: ic(Thermometer),
  Swelling: ic(Droplets),
  Inflammation: ic(Flame),
  "Burning Sensation": ic(Zap),
  Itching: ic(Hand),
  "Swollen Joints": ic(Bone),
  Snehapana: ic(Droplet),
  Vasti: ic(Droplets),
  Abhyanga: ic(HandHeart),
  "Curna Kizhi": ic(Leaf),
  "Rasna Sapthakam Kashayam": ic(Leaf),
  "Gandharvahastadi Erandam Kashayam": ic(Pill),
  "Raw Garlic": ic(Sprout),
  "Avoid High Purine Foods": ic(Beef),
  "Stay Hydrated": ic(GlassWater),
  "Maintain a Healthy Weight": ic(Scale),
  "Regular Exercise": ic(Activity),
};

/** A group of condition sections, each heading and its cards fading in as you scroll. */
function SectionGroup({ sections, tone, image }: { sections: CampaignSection[]; tone: "sage"; image?: string }) {
  if (!sections.length) return null;
  return (
    <section className={cn("relative isolate overflow-clip py-12 sm:py-16", !image && (tone === "sage" ? "bg-sage/25" : ""))}>
      {/* optional photo behind the section: pinned (parallax) on desktop, plain on touch and reduced motion, under a pale wash */}
      {image && (
        <>
          <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center motion-reduce:bg-scroll lg:bg-fixed" style={{ backgroundImage: `url('${image}')` }} />
          <div aria-hidden className="absolute inset-0 -z-10 bg-ivory/85" />
        </>
      )}
      <Container className="max-w-6xl">
        <div className="space-y-12">
            {sections.map((s) => (
              <Reveal key={s.heading}>
                <h2 className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">{s.heading}</h2>
                {s.paragraphs?.map((p) => (
                  <p key={p.slice(0, 40)} className="mt-3 max-w-3xl text-[15px] leading-relaxed text-forest-900/90 sm:text-base">{p}</p>
                ))}
                {s.items && (
                  <Stagger as="ul" gap={0.08} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
                    {s.items.map((t) => (
                      <StaggerItem as="li" key={t} y={36} className="flex h-full">
                        <InfoCard text={t} />
                      </StaggerItem>
                    ))}
                  </Stagger>
                )}
              </Reveal>
            ))}
          </div>
      </Container>
    </section>
  );
}

/** One card. "Label: text" items get an icon and the label as the card title, as on the original page. */
function InfoCard({ text }: { text: string }) {
  const i = text.indexOf(":");
  const label = i > 0 ? text.slice(0, i) : null;
  const body = i > 0 ? text.slice(i + 1).trim() : text;
  const icon = (label && ICONS[label]) || ic(Leaf);
  return (
    <div className="group flex h-full w-full flex-col rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft transition-[translate,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-lift">
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sage/60 text-forest-900 transition-transform duration-500 group-hover:scale-105">
          {icon}
        </span>
        {label && <h3 className="font-display text-xl font-semibold leading-tight text-forest-900">{label}</h3>}
      </div>
      <p className={`text-[15px] leading-relaxed text-forest-900/85 ${label ? "mt-4" : ""}`}>{body}</p>
    </div>
  );
}

/**
 * Ad landing page. Full-width banner with the booking form on it (desktop); on phones the form sits below the banner.
 * Then the numbers, the doctors, the condition details and reviews. Only the original site's content is shown.
 * The page has no site menu links; the header and footer come from the root layout.
 */
export function CampaignLanding({ campaign: c }: { campaign: CampaignPage }) {
  const d = campaignData(c);
  return (
    <>
      {/* banner: full-width photo, mirrored so the people sit on the left. Left: the disease name and buttons. Right: the form (desktop). */}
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
              <CtaLink href={ctaHref} external>Book your consultation</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" className="lg:border-white/40 lg:text-white lg:hover:bg-white lg:hover:text-forest-950">Call {site.phone.consult}</CtaLink>
            </div>
          </div>

          <div className="hidden lg:block">
            <BookForm variant="glass" />
          </div>
        </Container>
      </section>

      {/* phones: the form below the banner */}
      <section className="bg-ivory py-10 lg:hidden">
        <Container className="max-w-xl">
          <BookForm variant="solid" />
        </Container>
      </section>

      {/* numbers: one row on desktop */}
      <section className="relative z-10 bg-sage/25 py-10 sm:py-14 lg:-mt-20 lg:bg-transparent">
        <Container>
          <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-forest-900/10 bg-sage-100 shadow-soft sm:grid-cols-5 sm:rounded-3xl">
            {d.stats.map((s, i) => (
              <div
                key={s.label}
                className={cn(
                  "border-forest-900/10 px-3 py-4 text-center sm:px-4 sm:py-6",
                  i % 2 === 1 && "border-l",
                  i >= 2 && "border-t",
                  i === 4 && "col-span-2 sm:col-span-1",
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

      {/* disease content */}
      <SectionGroup sections={c.sections.filter((x) => x.group === "disease")} tone="sage" image="/images/end-to-end.webp" />

      {/* doctors */}
      {d.doctors.length > 0 && (
        <section className="relative isolate overflow-hidden py-12 sm:py-16">
          <Container>
            <h2 className="text-center font-display text-3xl font-semibold text-forest-900 sm:text-4xl">Doctors who treat {c.condition.toLowerCase()}</h2>
            <ul className="mt-10 grid gap-6 pt-16 md:grid-cols-3">
              {d.doctors.map((doc) => (
                <li key={doc.slug} className="flex">
                  <DoctorPopCard doctor={doc} />
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {/* treatment and lifestyle */}
      <SectionGroup sections={c.sections.filter((x) => x.group === "treatment")} tone="sage" />

      {/* related conditions and a last booking button */}
      <section className="pb-14 pt-14 sm:pb-20 sm:pt-20">
        <Container className="max-w-4xl text-center">
          <h2 className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">{d.categoryLabel} we treat</h2>
          <ul className="mt-6 flex flex-wrap justify-center gap-2">
            {d.conditions.map((x) => (
              <li key={x} className="rounded-full border border-forest-900/15 bg-white/70 px-4 py-2 text-sm text-forest-900">{x}</li>
            ))}
          </ul>
          <div className="mt-10">
            <CtaLink href={ctaHref} external>Make an appointment</CtaLink>
          </div>
        </Container>
      </section>
    </>
  );
}
