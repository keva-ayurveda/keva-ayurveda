import { ArrowDown } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { spotlightHero } from "@/content/spotlight";
import { GrowthLine } from "./growth-line";
import { TeamPortrait } from "./team-portrait";

/**
 * The spotlight opens on the people behind the story: every Keva doctor around the founder, between the story's two
 * bookends (2011 and 2026). They stand on the line that joins the two years: one centre growing to nine.
 */
export function SpotlightHero() {
  const { from, to } = spotlightHero;
  return (
    <section aria-labelledby="spotlight-title" className="relative isolate overflow-clip bg-forest-950 pb-9 sm:pb-12 pt-9 text-ivory sm:pt-16 lg:pb-20 lg:pt-20">
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[62rem] bg-[radial-gradient(46rem_30rem_at_50%_58%,rgb(147_218_151/0.3),transparent_70%),radial-gradient(60rem_26rem_at_50%_0%,rgb(44_85_64/0.75),transparent_70%)]" />
      <Container>
        <Reveal className="text-center">
          <p className="flex items-center justify-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-brass">
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            {spotlightHero.eyebrow}
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
          </p>
          <h1 id="spotlight-title" className="mx-auto mt-4 max-w-4xl text-balance text-[2.1rem] leading-[1.08] sm:leading-[1.05] text-ivory sm:text-5xl lg:text-6xl">
            {spotlightHero.title}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ivory/85 sm:text-lg">{spotlightHero.lead}</p>
          <a href="#journey-title" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ivory underline-offset-4 hover:underline">
            Read the story, year by year
            <ArrowDown aria-hidden className="size-4" />
          </a>
        </Reveal>

        {/* phones: the two years side by side above the team; wide screens: one at each shoulder of it */}
        <Reveal delay={140} className="relative mt-6 grid grid-cols-2 gap-x-6 lg:mt-4 lg:block">
          <Bookend year={from.year} label={from.label} detail={from.detail} className="lg:absolute lg:left-0 lg:top-10" />
          <Bookend year={to.year} label={to.label} detail={to.detail} className="text-right lg:absolute lg:right-0 lg:top-10" />
          <TeamPortrait className="col-span-2 mt-8 lg:mt-0" />
        </Reveal>
        {/* the panel's top edge is what the team stands behind */}
        <GrowthLine />
      </Container>
    </section>
  );
}

function Bookend({ year, label, detail, className }: { year: number; label: string; detail: string; className?: string }) {
  return (
    <div className={cn("lg:max-w-40", className)}>
      <p className="font-display text-4xl leading-none tabular-nums text-sage sm:text-5xl">{year}</p>
      <p className="mt-2 text-sm font-semibold text-ivory">{label}</p>
      <p className="mt-0.5 text-sm leading-snug text-ivory/80">{detail}</p>
    </div>
  );
}
