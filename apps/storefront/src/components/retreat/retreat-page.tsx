import Image from "next/image";
import Link from "next/link";
import { Award, BadgeCheck, Bus, Car, Check, Clock, Leaf, MapPin, Phone, Plane, TrainFront, Users, type LucideIcon } from "lucide-react";
import { RetreatEnquiryForm } from "@/components/retreat/retreat-enquiry-form";
import { FreshOnReturn } from "@/components/ui/fresh-on-return";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { retreat } from "@/content/retreat";
import { ctaHref, site, tel } from "@/content/site";

/*
 * The Balkatmane Ayurveda Retreat page: why stay, the packages with their durations, how to reach the
 * retreat, and an enquiry form (shown at the top and again at the end, as on the live page). The
 * enquiry is saved as an enquiry for the team to call back; nothing is booked or paid online.
 */

const featureIcons: Record<string, LucideIcon> = { award: Award, family: Users, ayurveda: Leaf, hospitality: MapPin };
const wayIcons: Record<string, LucideIcon> = { road: Car, bus: Bus, air: Plane, train: TrainFront };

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

export function RetreatPage() {
  const { hero, features, aboutKeva, aboutBalkatmane, gallery, packages, yoga, reach, associations } = retreat;
  return (
    <>
      {/* banner: photo under a dark green wash, the points on the left and the enquiry form on the right */}
      <section className="relative isolate overflow-hidden bg-forest-950">
        <Image src={hero.image.src} alt="" fill priority sizes="100vw" className="-z-20 object-cover" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/90 via-forest-950/60 to-forest-950/30" />
        <Container className="pb-9 pt-4 sm:pb-16 sm:pt-6">
          <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/80">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li>
                <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-white">
                Balkatmane Ayurveda Retreat
              </li>
            </ol>
          </nav>
          <div className="mt-6 grid items-center gap-7 sm:gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
            <div>
              <h1 className="text-balance font-display text-4xl font-semibold leading-[1.05] text-white sm:text-5xl lg:text-6xl">{hero.title}</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/90">{hero.lead}</p>
              <ul className="mt-6 space-y-2.5 text-base font-medium text-white">
                {hero.points.map((p) => (
                  <li key={p} className="flex items-start gap-2.5">
                    <Check aria-hidden className="mt-1 size-4 shrink-0 text-sage" />
                    {p}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <CtaLink href={ctaHref} external>
                  Get an Appointment
                </CtaLink>
                <CtaLink
                  href={tel(site.phone.consult)}
                  variant="outline"
                  arrow={false}
                  className="border-white/40 text-white hover:border-white hover:bg-white hover:text-forest-950"
                >
                  <Phone aria-hidden className="size-4" /> Call {site.phone.consult}
                </CtaLink>
              </div>
            </div>
            <div aria-labelledby="enquire-top-title" className="rounded-3xl bg-ivory p-5 text-forest-950 shadow-xl sm:p-6">
              <h2 id="enquire-top-title" className="font-display text-xl font-semibold leading-tight">
                Enquire Now
              </h2>
              <FreshOnReturn>
                <RetreatEnquiryForm className="mt-4" />
              </FreshOnReturn>
            </div>
          </div>
        </Container>
      </section>

      {/* four reasons to stay */}
      <section aria-label="Why stay at Balkatmane" className="py-9 sm:py-16">
        <Container>
          <ul className="grid gap-x-12 gap-y-7 sm:gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((item) => {
              const Icon = featureIcons[item.icon] ?? BadgeCheck;
              return (
                <li key={item.title} className="flex flex-col gap-3">
                  <Icon aria-hidden strokeWidth={1.5} className="size-10 text-gold-700" />
                  <h2 className="font-display text-xl font-semibold leading-snug text-forest-900">{item.title}</h2>
                  <p className={body}>{item.text}</p>
                </li>
              );
            })}
          </ul>
        </Container>
      </section>

      {/* who is behind it: Keva Ayurveda and the Balkatmane retreat, side by side */}
      <section className="border-t border-forest-900/15 py-9 sm:py-16">
        <Container className="grid gap-8 sm:gap-12 lg:grid-cols-2 lg:gap-24">
          {[aboutKeva, aboutBalkatmane].map((block) => (
            <div key={block.heading}>
              <h2 className={h2}>{block.heading}</h2>
              <div className="mt-5 space-y-4">
                {block.paragraphs.map((p) => (
                  <p key={p.slice(0, 40)} className={body}>
                    {rich(p)}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </Container>
      </section>

      {/* photo gallery */}
      <section aria-labelledby="gallery-title" className="bg-sage/25 py-9 sm:py-16">
        <Container>
          <h2 id="gallery-title" className={h2}>
            {gallery.heading}
          </h2>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {gallery.images.map((img) => (
              <li key={img.src} className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-forest-900/10">
                <Image
                  src={img.src}
                  alt={img.alt}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                  className="object-cover transition-transform duration-500 hover:scale-105"
                />
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* packages */}
      <section aria-labelledby="packages-title" className="py-9 sm:py-16">
        <Container>
          <h2 id="packages-title" className={h2}>
            {packages.heading}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {packages.items.map((p) => (
              <li key={p.id}>
                <a
                  href={`#${p.id}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-forest-900/25 px-4 text-sm font-medium text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage"
                >
                  {p.title}
                </a>
              </li>
            ))}
          </ul>

          <div className="mt-7 sm:mt-10 divide-y divide-forest-900/15 border-y border-forest-900/15">
            {packages.items.map((p, i) => (
              <article
                key={p.id}
                id={p.id}
                aria-labelledby={`${p.id}-title`}
                className={`grid scroll-mt-24 items-start gap-6 py-8 sm:py-10 sm:gap-8 lg:gap-14 ${i % 2 ? "lg:grid-cols-[minmax(0,1fr)_22rem]" : "lg:grid-cols-[22rem_minmax(0,1fr)]"}`}
              >
                <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl bg-forest-900/10 ${i % 2 ? "lg:order-2" : ""}`}>
                  <Image src={p.image.src} alt={p.image.alt} fill sizes="(min-width: 1024px) 352px, 100vw" className="object-cover" />
                </div>
                <div className={i % 2 ? "lg:order-1" : ""}>
                  <h3 id={`${p.id}-title`} className="font-display text-xl font-semibold leading-snug text-forest-900 sm:text-2xl">
                    {p.title}
                  </h3>
                  <p className={`${body} mt-3`}>{p.text}</p>
                  {"list" in p && (
                    <>
                      <h4 className="mt-5 text-sm font-semibold uppercase tracking-[0.12em] text-gold-700">{p.listHeading}</h4>
                      <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                        {p.list.map((item) => (
                          <li key={item} className="flex items-start gap-2 text-base text-forest-900">
                            <Check aria-hidden className="mt-1 size-4 shrink-0 text-gold-700" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <h4 className="mt-5 text-sm font-semibold uppercase tracking-[0.12em] text-gold-700">Duration of Treatment</h4>
                  <p className="mt-2 flex items-center gap-2 text-base font-semibold text-forest-900">
                    <Clock aria-hidden className="size-4 text-gold-700" />
                    {"duration" in p ? p.duration : p.durationOptions.join("  ·  ")}
                  </p>
                  <div className="mt-6">
                    <CtaLink href="#enquire-now">Enquire Now</CtaLink>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      {/* yoga and Ayurveda lifestyle: a heading on the live page, with the way to Aureva Yoga */}
      <section aria-labelledby="yoga-title" className="bg-forest-950 py-9 text-center sm:py-16">
        <Container>
          <h2 id="yoga-title" className="mx-auto max-w-3xl text-balance font-display text-2xl font-semibold leading-tight text-white sm:text-3xl">
            {yoga.heading}
          </h2>
          <div className="mt-6">
            <CtaLink href={site.yoga} external variant="gold">
              Explore Yoga
            </CtaLink>
          </div>
        </Container>
      </section>

      {/* how to reach */}
      <section aria-labelledby="reach-title" className="py-9 sm:py-16">
        <Container>
          <h2 id="reach-title" className={h2}>
            {reach.heading}
          </h2>
          <p className={`${body} mt-3 max-w-3xl`}>{reach.lead}</p>
          <ul className="mt-7 sm:mt-10 grid gap-x-14 gap-y-7 sm:gap-y-10 md:grid-cols-2">
            {reach.ways.map((way) => {
              const Icon = wayIcons[way.id] ?? MapPin;
              return (
                <li key={way.id}>
                  <h3 className="flex items-center gap-3 font-display text-xl font-semibold text-forest-900">
                    <Icon aria-hidden strokeWidth={1.5} className="size-7 text-gold-700" />
                    {way.title}
                  </h3>
                  <ul className="mt-3 space-y-2">
                    {way.points.map((point) => (
                      <li key={point} className={body}>
                        {point}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </Container>
      </section>

      {/* the enquiry form again, with the phone numbers and hours */}
      <section id="enquire-now" aria-labelledby="enquire-title" className="scroll-mt-16 bg-sage/25 py-9 sm:py-16">
        <Container className="grid items-start gap-7 sm:gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16">
          <div className="max-w-xl">
            <h2 id="enquire-title" className={h2}>
              Authentic, Affordable, Accessible Ayurveda For All!
            </h2>
            <p className={`${body} mt-4`}>Have a question? Call us now.</p>
            <ul className="mt-4 flex flex-col gap-1">
              {[site.phone.consult, site.phone.treatment].map((n) => (
                <li key={n}>
                  <a
                    href={tel(n)}
                    className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-forest-900 underline-offset-4 transition-colors duration-200 hover:text-gold-700 hover:underline"
                  >
                    <Phone aria-hidden className="size-4" /> {n}
                  </a>
                </li>
              ))}
            </ul>
            <p className={`${body} mt-4`}>We are open on: {site.hours}</p>
          </div>
          <div className="rounded-3xl bg-ivory p-5 sm:p-6">
            <FreshOnReturn>
              <RetreatEnquiryForm />
            </FreshOnReturn>
          </div>
        </Container>
      </section>

      {/* partners */}
      <section aria-labelledby="association-title" className="py-9 sm:py-16">
        <Container>
          <h2 id="association-title" className="text-center font-display text-xl font-semibold leading-snug text-forest-900 sm:text-2xl">
            {associations.heading}
          </h2>
          <ul className="mt-7 sm:mt-10 flex flex-wrap justify-center gap-x-8 gap-y-7 sm:gap-y-10 sm:gap-x-16">
            {associations.logos.map((logo) => (
              <li key={logo.src} className="h-16 w-[calc(50%-1rem)] sm:h-20 sm:w-[calc(33.333%-3rem)] lg:w-[calc(16.666%-3.5rem)]">
                <Image
                  src={logo.src}
                  alt={logo.name}
                  width={logo.width}
                  height={logo.height}
                  sizes="(min-width: 640px) 220px, 45vw"
                  className="mx-auto h-full w-auto rounded-2xl object-contain"
                />
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
