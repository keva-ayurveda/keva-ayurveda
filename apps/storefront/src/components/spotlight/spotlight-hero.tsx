import { ArrowDown } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { spotlightHero } from "@/content/spotlight";
import { YearRuler } from "./year-ruler";

/**
 * The spotlight opens on the two bookends of the story, 2011 and 2026, with the fifteen years between them laid out as
 * a ruler. Type does the work: the two years are the largest things on the page, and the ruler is the one motif the
 * page keeps returning to (the chapters below carry the same marks).
 */
export function SpotlightHero() {
  const { from, to } = spotlightHero;
  return (
    <section aria-labelledby="spotlight-title" className="relative isolate overflow-clip bg-mesh pb-12 pt-10 sm:pt-14 lg:pb-20 lg:pt-20">
      <Container>
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end lg:gap-8">
          <Reveal className="lg:col-span-7">
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-gold-700">
              <span aria-hidden className="h-px w-8 bg-current opacity-60" />
              {spotlightHero.eyebrow}
            </p>
            <h1 id="spotlight-title" className="mt-4 max-w-3xl text-balance text-[2.15rem] leading-[1.02] text-forest-900 sm:text-5xl lg:text-6xl xl:text-[4.4rem]">
              {spotlightHero.title}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">{spotlightHero.lead}</p>
            <a href="#journey-title" className="mt-7 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-forest-900 underline-offset-4 hover:underline">
              Read the story, year by year
              <ArrowDown aria-hidden className="size-4" />
            </a>
          </Reveal>

          {/* 2011 and 2026, side by side */}
          <Reveal delay={140} className="lg:col-span-5">
            <div className="grid grid-cols-2 overflow-hidden rounded-3xl border border-forest-900/10 bg-forest-950 text-ivory shadow-lift">
              <Bookend year={from.year} label={from.label} detail={from.detail} muted />
              <Bookend year={to.year} label={to.label} detail={to.detail} />
              <p className="col-span-2 border-t border-ivory/10 px-6 py-3 font-display text-sm tracking-[0.16em] text-brass sm:px-7">{spotlightHero.vision}</p>
            </div>
          </Reveal>
        </div>

        <Reveal delay={240} className="mt-10 lg:mt-14">
          <YearRuler />
        </Reveal>
      </Container>
    </section>
  );
}

function Bookend({ year, label, detail, muted = false }: { year: number; label: string; detail: string; muted?: boolean }) {
  return (
    <div className={muted ? "border-r border-ivory/10 p-6 sm:p-7" : "p-6 sm:p-7"}>
      <p className={`font-display text-5xl leading-none tabular-nums sm:text-6xl xl:text-7xl ${muted ? "text-ivory/55" : "text-sage"}`}>{year}</p>
      <p className="mt-4 text-sm font-semibold text-ivory">{label}</p>
      <p className="mt-1 text-sm leading-snug text-ivory/65">{detail}</p>
    </div>
  );
}
