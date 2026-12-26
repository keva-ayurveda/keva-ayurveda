import Image from "next/image";
import Link from "next/link";
import { ChevronDown, ShieldAlert } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { FaqShutterStyle } from "@/components/faq/faq-list";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { homeRemedies, remedyLetters, type RemedyBlock } from "@/content/home-remedies";
import { bookingHref, whatsappHref } from "@/content/site";
import { LetterIndex } from "./letter-index";

/*
 * The Home Remedies page: a photo banner with the title and the buttons, then the live page's opening and its note; then one drop-down
 * per letter (the FAQ page's open/close animation), each holding that letter's conditions as full-width cards with
 * every remedy. The letter index sits on the right and stays in view (a row above the list on phones); a letter
 * opens its drop-down. Server-rendered apart from that index.
 */

function Block({ block }: { block: RemedyBlock }) {
  if (typeof block === "string") return <p className="text-[0.9375rem] leading-relaxed text-forest-900/85">{block}</p>;
  if (Array.isArray(block)) {
    return (
      <ul className="grid gap-x-8 gap-y-2 md:grid-cols-2">
        {block.map((item) => (
          <li key={item} className="flex gap-2.5 text-[0.9375rem] leading-relaxed text-forest-900/85">
            <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-gold-500" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    );
  }
  return <h4 className="pt-1 text-sm font-semibold uppercase tracking-[0.1em] text-gold-700">{block.heading}</h4>;
}

export function HomeRemediesPage() {
  return (
    <>
      {/* the banner, built like the treatment pages': the photo with the trail over a soft wash at its top, then a
          dark panel over its lower edge with the title on the left and the buttons on the right */}
      <section aria-labelledby="home-remedies-title" className="relative isolate">
        <div className="relative h-[19rem] overflow-hidden bg-forest-950 sm:h-[26rem] lg:h-[34rem]">
          <Image src={homeRemedies.banner} alt="" fill priority sizes="100vw" className="object-cover object-[30%_55%]" />
          <span aria-hidden className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-forest-950/75 to-transparent" />
          <Container className="relative pt-4 sm:pt-6">
            <nav aria-label="Breadcrumb" className="text-xs font-medium uppercase tracking-[0.16em] text-white/85">
              <ol className="flex flex-wrap items-center gap-x-2">
                <li>
                  <Link href="/" className="inline-flex min-h-11 items-center underline-offset-4 transition-colors duration-200 hover:text-white hover:underline">
                    Home
                  </Link>
                </li>
                <li aria-hidden>/</li>
                <li aria-current="page" className="text-white">
                  {homeRemedies.title}
                </li>
              </ol>
            </nav>
          </Container>
        </div>

        <Container className="relative -mt-8 sm:-mt-10 lg:-mt-12">
          <div className="rounded-3xl bg-forest-950/65 p-5 text-white shadow-[0_24px_60px_-28px_rgb(13_31_23/0.7)] backdrop-blur-md sm:p-8 lg:p-10">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
              <h1 id="home-remedies-title" className="text-balance font-display text-3xl font-semibold leading-tight sm:text-4xl">
                {homeRemedies.title}
              </h1>
              <div className="flex flex-col gap-3 sm:flex-row">
                <EnquiryButton
                  href={whatsappHref(homeRemedies.whatsappMessage)}
                  about={homeRemedies.enquiryAbout}
                  variant="outline"
                  className="border-white bg-white text-forest-950 hover:border-sage hover:bg-sage"
                >
                  {homeRemedies.enquire}
                </EnquiryButton>
                <CtaLink href={`${bookingHref}?from=home-remedies`}>{homeRemedies.book}</CtaLink>
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* the live page's opening and its note, under the banner */}
      <section aria-label="About these remedies">
        <Container className="pt-8 sm:pt-12">
          <div className="space-y-3">
            {homeRemedies.intro.map((p) => (
              <p key={p} className="text-pretty text-base leading-relaxed text-forest-900/85 sm:text-[1.0625rem]">
                {p}
              </p>
            ))}
          </div>
          <p className="mt-5 flex gap-3 text-[0.9375rem] font-medium leading-relaxed text-forest-900">
            <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-700" />
            {homeRemedies.note}
          </p>
        </Container>
      </section>

      <Container className="py-8 sm:py-10 lg:py-12">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_9rem] lg:gap-12">
          <div className="lg:order-2">
            <LetterIndex label={homeRemedies.indexLabel} letters={remedyLetters.map((l) => l.letter)} />
          </div>

          <div className="min-w-0 space-y-3 lg:order-1">
            <FaqShutterStyle />
            {remedyLetters.map(({ letter, conditions }) => (
              <details
                key={letter}
                id={`letter-${letter.toLowerCase()}`}
                className="faq-item group scroll-mt-28 rounded-md border border-forest-900/12 bg-white/85 px-5 transition-[border-color,box-shadow] duration-300 open:border-forest-900/30 open:shadow-soft sm:px-6"
              >
                <summary className="flex min-h-16 cursor-pointer select-none list-none items-center gap-4 py-4 [&::-webkit-details-marker]:hidden">
                  <h2 className="w-10 shrink-0 font-display text-3xl font-semibold text-gold-700">{letter}</h2>
                  <span className="min-w-0 flex-1 text-sm leading-snug text-ink-soft sm:text-base">
                    {conditions.map((c) => c.name).join(" · ")}
                  </span>
                  <ChevronDown aria-hidden className="size-6 shrink-0 text-forest-900 transition-transform duration-300 group-open:rotate-180" />
                </summary>
                <div className="space-y-3 pb-5">
                  {conditions.map((c) => (
                    <article key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} className="scroll-mt-28 rounded-sm border border-forest-900/10 bg-ivory/60 p-5 sm:p-6">
                      <h3 id={`${c.id}-title`} className="font-display text-xl font-semibold text-forest-900">
                        {c.name}
                      </h3>
                      <div className="mt-3 space-y-3">
                        {c.blocks.map((b, i) => (
                          <Block key={i} block={b} />
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </div>
      </Container>
    </>
  );
}
