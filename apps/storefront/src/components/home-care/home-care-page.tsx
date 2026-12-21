import Image from "next/image";
import Link from "next/link";
import { Check, FlaskConical, HeartHandshake, Phone, type LucideIcon } from "lucide-react";
import { TreatmentIcon } from "@/components/treatments/treatment-parts";
import { Container } from "@/components/ui/container";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { CtaLink } from "@/components/ui/cta-link";
import { homeCare, homeCareEnquiryHref, type HomeCareIcon } from "@/content/home-care";
import { site, tel } from "@/content/site";

/*
 * The home care page: the live page's opening beside its picture, the two services (elder care and lab tests) each
 * with its requirements. The buttons open a WhatsApp enquiry; the site footer carries the closing call to action.
 */

const icons: Record<HomeCareIcon, LucideIcon> = { elder: HeartHandshake, lab: FlaskConical };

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

export function HomeCarePage() {
  const { image, services } = homeCare;
  return (
    <>
      <section aria-labelledby="home-care-title" className="bg-sage/25">
        <Container className="pb-10 pt-4 sm:pt-6 lg:pb-14">
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-ink-soft">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-forest-900 hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-forest-900">
                {homeCare.title}
              </li>
            </ol>
          </nav>

          <div className="mt-4 grid items-center gap-8 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16">
            <div>
              <h1 id="home-care-title" className="text-balance font-display text-3xl font-semibold leading-tight text-forest-900 sm:text-4xl lg:text-5xl">
                {homeCare.title}
              </h1>
              <p className="mt-3 text-base font-semibold text-gold-700 sm:text-lg">{homeCare.tagline}</p>
              <p className="mt-5 text-pretty font-display text-xl font-semibold leading-snug text-forest-900 sm:text-2xl">{homeCare.lead}</p>
              <div className="mt-4 max-w-2xl space-y-3">
                {homeCare.paragraphs.map((p) => (
                  <p key={p} className={body}>
                    {p}
                  </p>
                ))}
              </div>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <EnquiryButton href={homeCareEnquiryHref} about={homeCare.enquiryAbout()}>
                  {homeCare.book}
                </EnquiryButton>
                <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false}>
                  <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
                </CtaLink>
              </div>
            </div>
            <Image
              src={image.src}
              alt={image.alt}
              width={image.width}
              height={image.height}
              priority
              sizes="(min-width: 1024px) 26rem, (min-width: 640px) 24rem, 80vw"
              className="mx-auto h-auto w-full max-w-xs sm:max-w-sm lg:max-w-none"
            />
          </div>
        </Container>
      </section>

      <Container className="pb-12 lg:pb-16">
        {/*
         * The two services, each with what the visit needs. `appointment` is the live page's anchor, kept so old
         * links to it land here; scroll-mt keeps the cards clear of the fixed header.
         */}
        <div id="appointment" className="mt-10 scroll-mt-28 grid gap-6 lg:mt-14 lg:grid-cols-2 lg:gap-8">
          {services.map((service) => (
            <section
              key={service.title}
              aria-labelledby={`home-care-${service.icon}`}
              className="flex flex-col rounded-3xl border border-forest-900/10 bg-ivory p-6 shadow-soft sm:p-8"
            >
              <div className="flex items-center gap-4">
                <TreatmentIcon icon={icons[service.icon]} plain />
                <h2 id={`home-care-${service.icon}`} className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-3xl">
                  {service.title}
                </h2>
              </div>
              <h3 className="mt-6 text-sm font-semibold uppercase tracking-[0.1em] text-gold-700">{service.requirementsHeading}</h3>
              <ul className="mt-4 flex-1 space-y-3">
                {service.requirements.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check aria-hidden className="mt-1 size-5 shrink-0 text-gold-700" />
                    <span className={body}>{rich(item)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-7">
                <EnquiryButton href={homeCareEnquiryHref} about={homeCare.enquiryAbout(service.title)} variant="outline">
                  {homeCare.enquire}
                </EnquiryButton>
              </div>
            </section>
          ))}
        </div>
      </Container>
    </>
  );
}
