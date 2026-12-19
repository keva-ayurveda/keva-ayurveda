import Image from "next/image";
import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  Check,
  ClipboardCheck,
  CreditCard,
  FileText,
  Handshake,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Stethoscope,
  Timer,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Associations } from "@/components/sections/home/associations";
import { BookConsultationCard } from "@/components/consultation/book-consultation-card";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { insurance, type Logo } from "@/content/insurance";
import { tel } from "@/content/site";

/*
 * The insurance page: what the empanelment means, where cashless / reimbursement applies, the insurer
 * and TPA network, and an enquiry form. Information only: no claim is processed online.
 * Same banner as the treatment listing pages; open sections divided by hairlines, no boxed cards.
 */

const icons: Record<string, LucideIcon> = {
  award: BadgeCheck,
  building: Building2,
  card: CreditCard,
  clipboard: ClipboardCheck,
  document: FileText,
  handshake: Handshake,
  shield: ShieldCheck,
  stethoscope: Stethoscope,
  timer: Timer,
  wallet: Wallet,
};

/** `**text**` becomes bold; everything else is plain text. */
function rich(text: string) {
  return text.split("**").map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-forest-900">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

const body = "text-base leading-relaxed text-forest-900/85";
const h2 = "text-balance font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl";

function Paragraphs({ items, className }: { items: readonly string[]; className?: string }) {
  return (
    <div className={className ?? "mt-5 space-y-4"}>
      {items.map((p) => (
        <p key={p.slice(0, 40)} className={body}>
          {rich(p)}
        </p>
      ))}
    </div>
  );
}

function LogoItem({ logo }: { logo: Logo }) {
  return (
    // four to a row (two on phones); a short last row stays centred
    <li className="h-16 w-[calc(50%-1rem)] sm:h-20 sm:w-[calc(25%-3rem)]">
      <Image
        src={logo.src}
        alt={logo.name}
        width={logo.width}
        height={logo.height}
        sizes="(min-width: 640px) 220px, 45vw"
        // next/image does not resize vector files; they are served as they are
        unoptimized={logo.src.endsWith(".svg")}
        className="size-full object-contain"
      />
    </li>
  );
}

export function InsurancePage() {
  const { hero, gic, patients, cashless, rohini, why, coverage, networks, enquiry } = insurance;
  return (
    <>
      {/* banner: photo under a dark green wash; trail top left, title and buttons on the left */}
      <section className="relative isolate overflow-hidden bg-forest-950">
        <Image src={hero.image} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[15%_50%] lg:object-center" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/85 via-forest-950/40 to-transparent" />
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
                {hero.title}
              </li>
            </ol>
          </nav>
          {/* the award sits on the right of the photo, so text and buttons keep to the left */}
          <div className="mt-6 flex flex-1 flex-col justify-center lg:max-w-[55%]">
            <h1 className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-6xl">{hero.title}</h1>
            <p className="mt-5 text-lg leading-relaxed text-white/90">{hero.lead}</p>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-white">
              {hero.facts.map((f) => (
                <li key={f} className="inline-flex items-center gap-1.5">
                  <ShieldCheck aria-hidden className="size-4 text-sage" />
                  {f}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <CtaLink href="#enquire">Enquire now</CtaLink>
              <CtaLink
                href={tel(coverage.phone)}
                variant="outline"
                arrow={false}
                className="border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950"
              >
                <Phone aria-hidden className="size-4" /> Call {coverage.phone}
              </CtaLink>
            </div>
          </div>
        </Container>
      </section>

      {/* GIC empanelment: the announcement beside the certificate and its details */}
      <section aria-labelledby="gic-title" className="py-12 sm:py-16">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
          <div className="max-w-3xl">
            <h2 id="gic-title" className={h2}>
              {gic.heading}
            </h2>
            <p className="mt-3 text-base font-medium leading-snug text-gold-700 sm:text-lg">{gic.lead}</p>
            <Paragraphs items={gic.paragraphs} />

            <h3 className="mt-10 font-display text-xl font-semibold leading-snug text-forest-900">{patients.heading}</h3>
            <Paragraphs items={patients.paragraphs} className="mt-4 space-y-4" />
            <p className={`${body} mt-4`}>{patients.listLead}</p>
            <ul className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">
              {patients.items.map((item) => {
                const Icon = icons[item.icon] ?? Check;
                return (
                  <li key={item.text} className="flex items-center gap-4">
                    <Icon aria-hidden strokeWidth={1.5} className="size-9 shrink-0 text-gold-700" />
                    <span className="text-base leading-snug text-forest-900">{item.text}</span>
                  </li>
                );
              })}
            </ul>

            <p className={`${body} mt-10`}>{gic.closing}</p>
            <p className="mt-4 font-display text-lg font-semibold text-gold-700">{gic.motto}</p>
          </div>

          <aside aria-labelledby="gic-details-title" className="lg:sticky lg:top-24 lg:self-start">
<h3 id="gic-details-title" className="font-display text-lg font-semibold text-forest-900">
              {gic.detailsHeading}
            </h3>
            <dl className="mt-3 divide-y divide-forest-900/15 border-y border-forest-900/15">
              {gic.details.map((d) => (
                <div key={d.label} className="flex items-baseline justify-between gap-6 py-3">
                  <dt className="shrink-0 text-sm text-ink-soft">{d.label}</dt>
                  <dd className="text-right text-sm font-semibold text-forest-900">{d.value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </Container>
      </section>

      {/* cashless / reimbursement and ROHINI, side by side */}
      <section className="border-t border-forest-900/15 py-14 sm:py-20">
        <Container className="grid gap-14 lg:grid-cols-2 lg:gap-28">
          <div aria-labelledby="cashless-title">
            <h2 id="cashless-title" className={h2}>
              {cashless.heading}
            </h2>
            <Paragraphs items={cashless.paragraphs} className="mt-7 space-y-5" />
            <p className="mt-9 flex items-start gap-3 rounded-2xl bg-sage-100 px-5 py-4 text-base leading-relaxed text-forest-900">
              <MapPin aria-hidden className="mt-1 size-5 shrink-0" />
              <span>{rich(cashless.note)}</span>
            </p>
          </div>
          <div aria-labelledby="rohini-title">
            <h2 id="rohini-title" className={h2}>
              {rohini.heading}
            </h2>
            <Paragraphs items={rohini.paragraphs} className="mt-7 space-y-5" />
          </div>
        </Container>
      </section>

      {/* why choose */}
      <section aria-labelledby="why-title" className="bg-sage/25 py-12 sm:py-16">
        <Container>
          <h2 id="why-title" className={`${h2} max-w-3xl`}>
            {why.heading}
          </h2>
          <ul className="mt-10 grid gap-x-16 gap-y-8 sm:grid-cols-2 lg:gap-x-24 lg:gap-y-10">
            {why.items.map((item) => {
              const Icon = icons[item.icon] ?? Check;
              return (
                <li key={item.text} className="flex items-center gap-5">
                  <Icon aria-hidden strokeWidth={1.5} className="size-10 shrink-0 text-gold-700" />
                  <span className="text-lg font-semibold leading-snug text-forest-900">{item.text}</span>
                </li>
              );
            })}
          </ul>
        </Container>
      </section>

      {/* coverage, then the insurer and TPA network */}
      <section className="py-12 sm:py-16">
        <Container>
          <div className="max-w-3xl">
            <h2 className={h2}>{coverage.heading}</h2>
            <Paragraphs items={coverage.paragraphs} />
            <p className="mt-6 text-base text-forest-900">
              <span className="font-semibold">Call Now:</span>{" "}
              <a
                href={tel(coverage.phone)}
                className="inline-flex min-h-11 items-center font-semibold text-gold-700 underline underline-offset-4 transition-colors duration-200 hover:text-forest-900"
              >
                {coverage.phone}
              </a>
            </p>
          </div>

          {networks.map((group) => (
            <div key={group.id} aria-labelledby={group.id} className="mt-10 border-t border-forest-900/15 pt-10 sm:mt-12 sm:pt-12">
              <h2 id={group.id} className="text-center font-display text-xl font-semibold leading-snug text-forest-900 sm:text-2xl">
                {group.heading}
              </h2>
              <ul className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-10 sm:gap-x-16 sm:gap-y-14">
                {group.logos.map((l) => (
                  <LogoItem key={l.src} logo={l} />
                ))}
              </ul>
            </div>
          ))}
        </Container>
      </section>

      {/* enquiry: who to ask, then the booking card */}
      <section id="enquire" aria-labelledby="enquire-title" className="bg-sage/25 py-12 sm:py-16">
        <Container className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16">
          <div className="max-w-2xl">
            <h2 id="enquire-title" className={h2}>
              {enquiry.heading}
            </h2>
            <Paragraphs items={[enquiry.paragraphs[0]]} />
            <p className={`${body} mt-4`}>{enquiry.unsure}</p>
            <ul className="mt-4 flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-8">
              <li>
                <a
                  href={tel(enquiry.phone)}
                  className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-forest-900 underline-offset-4 transition-colors duration-200 hover:text-gold-700 hover:underline"
                >
                  <Phone aria-hidden className="size-4" /> {enquiry.phone}
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${enquiry.email}`}
                  className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-forest-900 underline-offset-4 transition-colors duration-200 hover:text-gold-700 hover:underline"
                >
                  <Mail aria-hidden className="size-4" /> {enquiry.email}
                </a>
              </li>
            </ul>
            <Paragraphs items={[enquiry.paragraphs[1]]} className="mt-4" />
            <p className="mt-8 font-display text-xl font-semibold leading-snug text-forest-900">{enquiry.motto}</p>
          </div>

          <div>
            <p className="mb-3 font-display text-2xl font-semibold text-forest-900">
              {enquiry.bookHeading}
            </p>
            <BookConsultationCard variant="solid" from="insurance" />
          </div>
        </Container>
      </section>

      <Associations />
    </>
  );
}
