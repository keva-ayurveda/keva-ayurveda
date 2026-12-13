import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { accreditation, type Accreditation } from "@/content/home";

/** One badge: the official logo on a white disc when the content has one, the name as text on a glass disc otherwise. */
function Badge({ b }: { b: Accreditation }) {
  return (
    <li className="grid aspect-square w-full max-w-28 place-items-center sm:max-w-36 lg:max-w-40">
      {b.logo ? (
        <span className="relative grid size-[86%] place-items-center overflow-hidden rounded-full bg-white shadow-[0_14px_32px_-14px_rgb(0_0_0/0.55)]">
          <Image src={b.logo} alt={`${b.name} ${b.note}`} fill sizes="8rem" className="object-contain p-3.5" />
        </span>
      ) : (
        <span className="grid size-[86%] place-content-center rounded-full bg-white/10 text-center ring-1 ring-white/30">
          <span className="font-display text-xl font-bold leading-none tracking-tight text-white sm:text-2xl lg:text-[1.7rem]">{b.name}</span>
          <span className="mt-1 text-[9px] font-medium uppercase tracking-[0.14em] text-white/85 sm:text-[11px]">{b.note}</span>
        </span>
      )}
    </li>
  );
}

/**
 * "Your Wellbeing & Privacy Come First" — a dark green panel with the promise on the left and the accreditation
 * badges on the right (one above two on desktop, a row of three on phones). Layout after the client's reference.
 */
export function Accreditations() {
  const { title, text, badges } = accreditation;
  return (
    <section aria-labelledby="accreditations-title" className="py-10 sm:py-14 lg:py-16">
      <Container>
        <Reveal>
          <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-forest-800 px-6 py-10 sm:px-10 sm:py-14 lg:rounded-[2.5rem] lg:px-16 lg:py-20">
            {/* backdrop: faint rings spreading out from behind the badge cluster (bottom-centre on phones, where the
                badges sit under the text), with a soft sage glow at their centre, fading to plain green on the text side */}
            <div
              aria-hidden
              className="absolute inset-0 -z-10 [--ring-x:50%] [--ring-y:88%] [mask-image:linear-gradient(to_top,#000_35%,rgb(0_0_0/0.35))] lg:[--ring-x:76%] lg:[--ring-y:50%] lg:[mask-image:linear-gradient(to_right,transparent_5%,#000_60%)]"
              style={{
                backgroundImage:
                  "radial-gradient(circle at var(--ring-x) var(--ring-y), rgb(147 218 151 / 0.16), transparent 34%), repeating-radial-gradient(circle at var(--ring-x) var(--ring-y), rgb(255 255 255 / 0.07) 0, rgb(255 255 255 / 0.07) 1px, transparent 1px, transparent 68px)",
              }}
            />
            <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-14">
              <div>
                <span className="grid size-14 place-items-center rounded-2xl bg-sage text-forest-950 sm:size-16">
                  <ShieldCheck aria-hidden className="size-7 sm:size-8" strokeWidth={1.6} />
                </span>
                <h2 id="accreditations-title" className="mt-6 text-balance text-[1.65rem] font-semibold leading-tight text-white sm:text-4xl lg:text-5xl">{title}</h2>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">{text}</p>
              </div>
              <ul aria-label="Accreditations" className="mx-auto grid w-full max-w-sm grid-cols-3 justify-items-center gap-3 sm:gap-5 lg:max-w-[22rem] lg:grid-cols-2 lg:gap-x-4 lg:gap-y-2 lg:[&>li:first-child]:col-span-2">
                {badges.map((b) => (
                  <Badge key={b.name} b={b} />
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
