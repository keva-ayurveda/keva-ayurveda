import Image from "next/image";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { accreditation, type Accreditation } from "@/content/home";

/** Fine print grain (SVG fractal noise), tiled over the panel so the green reads as a printed surface, not flat colour. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/**
 * A guilloché rosette: the fine engraved line pattern of certificates and seals, drawn as two sets of rotated ellipses
 * inside a double ring and a dotted ring. Lines stay hairline at any size (non-scaling strokes).
 */
export function Rosette({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="-360 -360 720 720" fill="none" stroke="currentColor" className={className}>
      <g className="[&_*]:[vector-effect:non-scaling-stroke]" strokeWidth={0.7}>
        {Array.from({ length: 36 }, (_, i) => (
          <ellipse key={`a${i}`} rx={296} ry={102} transform={`rotate(${i * 5})`} />
        ))}
        {Array.from({ length: 24 }, (_, i) => (
          <ellipse key={`b${i}`} rx={194} ry={128} transform={`rotate(${i * 7.5})`} opacity={0.7} />
        ))}
        <circle r={316} strokeWidth={1} />
        <circle r={324} />
        <circle r={340} strokeWidth={1.4} strokeDasharray="0.1 9" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** One accreditation as a seal: the official logo (or the name, when there is no artwork) on a white disc ringed in brass, with a plain caption. */
function Seal({ b }: { b: Accreditation }) {
  return (
    <li className="flex flex-col items-center text-center">
      <span className="relative grid size-20 place-items-center rounded-full bg-white shadow-[0_20px_40px_-18px_rgb(0_0_0/0.7)] outline outline-1 outline-offset-4 outline-brass/70 sm:size-28 sm:outline-offset-[6px] lg:size-32">
        {b.logo ? (
          <Image src={b.logo} alt="" fill sizes="8rem" className="object-contain p-3 sm:p-4" />
        ) : (
          <span className="font-display text-xl font-bold tracking-tight text-forest-950 sm:text-[1.7rem]">{b.name}</span>
        )}
      </span>
      <span className="mt-3.5 text-[11px] font-medium leading-tight text-white/80 sm:mt-5 sm:text-sm">
        {b.name} {b.note.toLowerCase()}
      </span>
    </li>
  );
}

/**
 * "Your Wellbeing & Privacy Come First": a deep green panel with the promise on the left and the accreditations on the
 * right as matching seals (one above two on desktop, a row of three on phones; layout after the client's reference).
 * Behind the seals sits a brass guilloché rosette, the line work of a certificate, so the backdrop itself reads as
 * "certified"; a soft sage glow and a print grain give the panel depth. /best-ayurveda-hospital-in-india passes its own heading, list and seals.
 */
export function Accreditations({
  id = "accreditations-title",
  title = accreditation.title,
  badges = accreditation.badges,
  children,
}: {
  id?: string;
  title?: string;
  badges?: Accreditation[];
  /** what sits under the heading; the home page's paragraph by default */
  children?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="py-8 sm:py-14 lg:py-16">
      <Container>
        <Reveal>
          <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-forest-900 bg-[linear-gradient(140deg,var(--color-forest-800),var(--color-forest-950)_75%)] px-6 py-8 ring-1 ring-inset ring-white/10 sm:px-10 sm:py-14 lg:rounded-[2.5rem] lg:px-16 lg:py-20">
            <div aria-hidden className="absolute inset-0 -z-10 opacity-[0.16] mix-blend-soft-light" style={{ backgroundImage: GRAIN }} />
            <div className="grid items-center gap-8 sm:gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-14">
              <div>
                <h2 id={id} className="text-balance text-[1.5rem] font-semibold leading-tight text-white sm:text-4xl lg:text-5xl">
                  {title}
                </h2>
                {children ?? <p className="mt-5 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">{accreditation.text}</p>}
              </div>
              <div className="relative">
                {/* glow and rosette are centred on the seals themselves, so they stay aligned at every width */}
                <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[30rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(147_218_151/0.16),transparent_60%)] sm:size-[40rem]" />
                <Rosette className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-[26rem] max-w-none -translate-x-1/2 -translate-y-1/2 text-brass opacity-35 sm:w-[36rem] lg:w-[42rem]" />
                <ul aria-label="Accreditations" className="mx-auto grid w-full max-w-sm grid-cols-3 justify-items-center gap-3 sm:gap-6 lg:max-w-[22rem] lg:grid-cols-2 lg:gap-x-6 lg:gap-y-8 lg:[&>li:first-child]:col-span-2">
                  {badges.map((b) => (
                    <Seal key={b.name} b={b} />
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
