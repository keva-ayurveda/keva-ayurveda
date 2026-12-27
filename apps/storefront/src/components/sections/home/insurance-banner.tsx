import Image from "next/image";
import { Check, ShieldCheck } from "lucide-react";
import { EnquiryButton } from "@/components/enquiry/enquiry-button";
import { onPhotoOutline } from "@/components/pages/photo-hero";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { Reveal } from "@/components/ui/reveal";
import { insurance } from "@/content/insurance";
import { whatsappHref } from "@/content/site";
import { Rosette } from "./accreditations";

/** The emblem's shield mark: two greens with a sage rim and a cream tick, drawn inline (no image request). */
function Shield({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 232" fill="none" className={className}>
      <defs>
        <linearGradient id="insurance-shield" x1="30" y1="20" x2="170" y2="210" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5fa364" />
          <stop offset="1" stopColor="#2f6b3c" />
        </linearGradient>
      </defs>
      <path d="M100 6l88 32v74c0 58-39 96-88 114-49-18-88-56-88-114V38l88-32Z" fill="#93da97" />
      <path d="M100 22l73 27v63c0 48-32 80-73 96-41-16-73-48-73-96V49l73-27Z" fill="url(#insurance-shield)" />
      {/* the left half a shade lighter, as a folded shield catches the light */}
      <path d="M100 22v186c-41-16-73-48-73-96V49l73-27Z" fill="#fff" opacity=".07" />
      <path d="M62 116l27 29 51-60" stroke="#f4f1e4" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The small insurance card: tells a patient that Ayurveda treatment here can be covered by insurance. A dark green
 * card: the message, four facts and the buttons on the left; on the right an emblem in the look of the home page's
 * accreditation panel: the GIC trophy over the brass certificate rosette with a shield-and-tick mark on its corner, and
 * under it a seal naming the GIC empanelment and its ID. On phones the emblem sits under the text. "Check your cover" opens the enquiry popup with
 * the insurance message. Shown under the doctors on the home page and on /best-ayurveda-doctor-in-bangalore.
 * Copy: content/insurance.ts.
 */
export function InsuranceBanner({ from, className = "py-9 sm:py-14 lg:py-16" }: { /** which page it is on, for the link's `from` */ from: string; className?: string }) {
  const b = insurance.banner;
  return (
    <section aria-labelledby="insurance-banner-title" className={className}>
      <Container>
        <Reveal>
          <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-forest-950 bg-[linear-gradient(135deg,var(--color-forest-800),var(--color-forest-950)_75%)] ring-1 ring-inset ring-white/10 lg:grid lg:grid-cols-[1.35fr_1fr] lg:items-center lg:rounded-[2rem]">
            <div className="px-5 pt-6 sm:px-8 sm:pt-8 lg:py-9 lg:pl-10 lg:pr-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-inset ring-white/15">
                <ShieldCheck aria-hidden className="size-4 text-sage" strokeWidth={2} />
                <span className="uppercase tracking-[0.14em]">{b.eyebrow}</span>
              </p>
              <h2 id="insurance-banner-title" className="mt-3.5 text-balance text-2xl font-semibold leading-tight text-white sm:text-3xl lg:text-[2rem]">
                {b.title}
              </h2>
              <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-white/85 sm:text-base">{b.text}</p>
              <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5">
                {b.facts.map((f) => (
                  <li key={f} className="flex items-center gap-1.5 text-sm font-medium text-white">
                    <Check aria-hidden className="size-4 shrink-0 text-sage" strokeWidth={2.5} />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                <EnquiryButton href={whatsappHref(insurance.hero.enquiry.whatsapp)} about={insurance.hero.enquiry.about}>
                  {b.check}
                </EnquiryButton>
                <CtaLink href={`${b.more.href}?from=${from}`} variant="outline" className={onPhotoOutline}>
                  {b.more.label}
                </CtaLink>
              </div>
              <p className="mt-3.5 text-xs leading-relaxed text-white/65">{b.note}</p>
            </div>

            {/* the emblem: beside the text from lg, under it on phones and tablets. Glow and rosette are centred on the trophy. */}
            <div className="relative flex flex-col items-center px-5 pb-7 pt-12 lg:py-8">
              <div className="relative grid place-items-center">
                <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[20rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(147_218_151/0.2),transparent_60%)]" />
                <Rosette className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-[15rem] max-w-none -translate-x-1/2 -translate-y-1/2 text-brass opacity-40 sm:w-[17rem] lg:w-[24rem]" />
                <Image
                  src={b.trophy.src}
                  alt={b.trophy.alt}
                  width={b.trophy.width}
                  height={b.trophy.height}
                  sizes="(min-width: 1024px) 11rem, 8rem"
                  className="h-36 w-auto drop-shadow-[0_18px_30px_rgb(0_0_0/0.5)] sm:h-40 lg:h-52"
                />
                {/* the shield, as a "verified" mark on the trophy's lower corner */}
                <Shield className="absolute -bottom-2 -right-7 h-16 w-auto drop-shadow-[0_10px_18px_rgb(0_0_0/0.5)] sm:h-[4.5rem] lg:-right-9 lg:h-24" />
              </div>
              {/* the seal: real text, under the trophy */}
              <p className="relative mt-3 flex items-center gap-2.5 rounded-2xl bg-ivory py-2 pl-2.5 pr-4 shadow-[0_14px_30px_-12px_rgb(0_0_0/0.6)] sm:gap-3 sm:py-2.5 sm:pl-3 sm:pr-5">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest-900 text-sage sm:size-10">
                  <ShieldCheck className="size-5" strokeWidth={1.9} />
                </span>
                <span className="text-left">
                  <span className="block font-display text-sm font-semibold leading-tight text-forest-900 sm:text-base">{b.seal.title}</span>
                  <span className="mt-0.5 block text-xs text-ink-soft">
                    {b.seal.idLabel} <span className="font-semibold tabular-nums text-forest-900">{b.seal.id}</span>
                  </span>
                </span>
              </p>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
