import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Clock,
  Phone,
  PhoneCall,
  ShieldCheck,
  SprayCan,
  Thermometer,
  Timer,
  Video,
  type LucideIcon,
} from "lucide-react";
import { BookConsultationCard } from "@/components/consultation/book-consultation-card";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { covid, type CovidIcon } from "@/content/covid";
import { founderDoctor } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";

/*
 * The COVID-19 safety page: the live page's banner as the hero with a dark panel over its lower edge (title and the
 * two buttons, as on a treatment page), then the founder's letter with the branch protocols as an icon list, beside
 * a booking card and the clinic's numbers.
 */

const icons: Record<CovidIcon, LucideIcon> = {
  phone: PhoneCall,
  thermometer: Thermometer,
  clock: Timer,
  spray: SprayCan,
  mask: ShieldCheck,
  video: Video,
  bed: BedDouble,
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

const body = "text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]";
const contactLink =
  "inline-flex min-h-11 items-center gap-2 text-base font-semibold text-forest-900 underline-offset-4 transition-colors duration-200 hover:text-gold-700 hover:underline";

export function CovidPage() {
  const { banner, protocols, insurance, signOff, aside } = covid;
  return (
    <>
      <section aria-labelledby="covid-title" className="relative isolate">
        {/*
         * The live page's banner as the hero. Its wording is drawn into the picture, so it is shown whole (never
         * cropped) on a block of the picture's own green: room above for the trail, and below for the panel.
         */}
        <div className="bg-[#356736] pb-10 sm:pb-12 lg:pb-14">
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
                  {covid.title}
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
          <div className="rounded-3xl bg-forest-950/65 p-5 text-white shadow-[0_24px_60px_-28px_rgb(13_31_23/0.7)] backdrop-blur-md sm:p-8 lg:p-10">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
              <div className="min-w-0">
                <h1 id="covid-title" className="text-balance font-display text-3xl font-semibold leading-tight sm:text-4xl">
                  {covid.title}
                </h1>
                <p className="mt-3 text-pretty text-base leading-snug text-white/85 sm:text-lg">{covid.lead}</p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <CtaLink
                  href={tel(site.phone.consult)}
                  variant="outline"
                  arrow={false}
                  className="border-white bg-white text-forest-950 hover:border-sage hover:bg-sage"
                >
                  <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
                </CtaLink>
                <CtaLink href={`${bookingHref}?from=covid-19`}>{covid.book}</CtaLink>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <Container className="pb-10 lg:pb-14">
        <div className="mt-10 grid items-start gap-12 lg:mt-14 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
          {/* the letter */}
          <article className="max-w-3xl">
            <p className="font-display text-2xl font-semibold text-forest-900 sm:text-3xl">{covid.greeting}</p>
            <p className={`${body} mt-5`}>{covid.intro}</p>

            <h2 className="mt-10 font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
              {covid.protocolsHeading}
            </h2>
            <ul className="mt-7 space-y-6">
              {protocols.map((item) => (
                <li key={item.text} className="flex items-start gap-5">
                  <TreatmentIcon icon={icons[item.icon]} plain />
                  <span className={`${body} pt-1`}>{item.text}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 rounded-2xl bg-sage-100 px-5 py-5 sm:px-6">
              <p className="text-pretty text-base leading-relaxed text-forest-900">{rich(insurance.text)}</p>
              <Link
                href={insurance.link.href}
                className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-base font-semibold text-forest-900 underline underline-offset-4 transition-colors duration-200 hover:text-gold-700"
              >
                {insurance.link.label}
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>

            <p className={`${body} mt-8`}>{covid.closing}</p>

            <footer className="mt-8 border-t border-forest-900/12 pt-6">
              <p className="text-base text-ink-soft">{signOff.thanks}</p>
              <p className="mt-2 font-display text-xl font-semibold text-forest-900">
                <Link
                  href={`/doctors/${founderDoctor.slug}`}
                  className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-gold-700 hover:underline"
                >
                  {signOff.name}
                </Link>
              </p>
              <p className="text-base leading-relaxed text-forest-900/85">
                {signOff.role}
                <br />
                {signOff.company}
              </p>
            </footer>
          </article>

          {/* booking and the clinic's numbers; follows the letter down the page on wide screens */}
          <aside aria-labelledby="covid-book-title" className="lg:sticky lg:top-28">
            <h2 id="covid-book-title" className="mb-3 font-display text-2xl font-semibold text-forest-900">
              {aside.heading}
            </h2>
            <BookConsultationCard variant="solid" from="covid-19" />
            <dl className="mt-6 space-y-1">
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{aside.callLabel}</dt>
                <dd className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-6 lg:flex-col">
                  {[site.phone.consult, site.phone.treatment].map((number) => (
                    <a key={number} href={tel(number)} className={contactLink}>
                      <Phone aria-hidden className="size-4" /> {number}
                    </a>
                  ))}
                </dd>
              </div>
              <div className="pt-3">
                <dt className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{aside.hoursLabel}</dt>
                <dd className="mt-1.5 flex items-center gap-2 text-base font-semibold text-forest-900">
                  <Clock aria-hidden className="size-4" /> {site.hours}
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </Container>
    </>
  );
}
