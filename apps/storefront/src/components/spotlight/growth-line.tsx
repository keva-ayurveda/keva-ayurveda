"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BadgeCheck, CalendarDays, MapPin, Trophy } from "lucide-react";
import { CountUp } from "@/components/ui/count-up";
import { cn } from "@/lib/cn";
import { growthLine, spotlightStats } from "@/content/spotlight";
import { Laurel } from "./laurel";

const POINTS = growthLine();
const STATS = spotlightStats();
const COUNTS = [
  { value: STATS.years, label: "years", icon: CalendarDays },
  { value: STATS.centres, label: "centres", icon: MapPin },
  { value: STATS.nabh, label: "NABH accreditations", icon: BadgeCheck },
  { value: STATS.awards, label: "awards and recognitions", icon: Trophy },
];

/* The drawing's own units; the HTML marks over it use the same numbers as percentages, so the two always line up. */
const W = 1600;
const H = 300;
const BASE = 270;
const TOP = 78;
const xOf = (i: number) => ((i + 0.5) / POINTS.length) * W;
const yOf = (centres: number) => BASE - ((centres - 1) / (STATS.centres - 1)) * (BASE - TOP);

/** One smooth climb: flat between openings, easing up to each new centre. */
const LINE = POINTS.reduce((d, p, i) => {
  if (i === 0) return `M0 ${yOf(1)} L${xOf(0)} ${yOf(p.centres)}`;
  const mid = (xOf(i - 1) + xOf(i)) / 2;
  return `${d} C${mid} ${yOf(POINTS[i - 1]!.centres)}, ${mid} ${yOf(p.centres)}, ${xOf(i)} ${yOf(p.centres)}`;
}, "");
const END = `L${W} ${yOf(STATS.centres)}`;

/**
 * Fifteen years as one climbing line, from one centre to nine. Each centre is named where it opened, a seal marks an
 * NABH year and small brass ticks count the awards. Pointing at, tapping or tabbing to a year shows it in the card
 * below, with a link to its entry in the story. The line draws once, when it scrolls into view.
 */
export function GrowthLine() {
  const ref = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [picked, setPicked] = useState(0);
  const point = POINTS[picked]!;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setDrawn(true);
        io.disconnect();
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} data-drawn={drawn || undefined} className="group/line overflow-hidden rounded-3xl border border-ivory/12 bg-forest-950/70 text-ivory shadow-lift backdrop-blur-md">
      <dl className="grid grid-cols-2 gap-px bg-ivory/10 lg:grid-cols-4">
        {COUNTS.map((c) => (
          <div key={c.label} className="flex flex-col bg-forest-950/80 px-4 py-4 sm:px-8 sm:py-6">
            <dt className="order-2 mt-1.5 text-sm leading-snug sm:mt-2 text-ivory/70">{c.label}</dt>
            <dd className="order-1 flex items-center justify-between gap-3 font-display text-4xl leading-none tabular-nums text-ivory sm:text-6xl">
              <CountUp value={c.value} />
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border border-brass/40 bg-brass/10 text-brass sm:size-12">
                <c.icon className="size-5 sm:size-6" strokeWidth={1.6} />
              </span>
            </dd>
          </div>
        ))}
      </dl>

      {/* phones swipe the line sideways */}
      <div className="overflow-x-auto overscroll-x-contain [scrollbar-width:none]" tabIndex={-1}>
        <div className="relative min-w-[46rem] pt-4 sm:min-w-[60rem]">
          {/* below wide screens the key sits in the empty corner over the first years, and scrolls away with them */}
          <Key className="absolute top-3.5 left-4 z-10 flex gap-4 sm:left-8 lg:hidden" />
          <div className="relative" style={{ aspectRatio: `${W} / ${H}` }}>
            <svg viewBox={`0 0 ${W} ${H}`} aria-hidden className="absolute inset-0 size-full">
              <defs>
                <linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-brass)" stopOpacity="0.34" />
                  <stop offset="1" stopColor="var(--color-brass)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={`${LINE} ${END} L${W} ${H} L0 ${H} Z`} fill="url(#growth-fill)" className="opacity-0 transition-opacity delay-700 duration-1000 group-data-[drawn]/line:opacity-100 motion-reduce:transition-none" />
              <path d={`${LINE} ${END}`} pathLength={1} fill="none" strokeWidth={3} className="stroke-brass [stroke-dasharray:1] [stroke-dashoffset:1] transition-[stroke-dashoffset] duration-[2200ms] ease-out group-data-[drawn]/line:[stroke-dashoffset:0] motion-reduce:transition-none" />
              <line x1={xOf(picked)} x2={xOf(picked)} y1={yOf(point.centres)} y2={H} strokeWidth={1.5} strokeDasharray="4 6" className="stroke-ivory/40" />
            </svg>
            {POINTS.map((p, i) => (
              <span key={p.year} aria-hidden className="pointer-events-none absolute" style={{ left: `${(xOf(i) / W) * 100}%`, top: `${(yOf(p.centres) / H) * 100}%` }}>
                {(p.opened.length > 0 || i === picked) && (
                  <span className={cn("absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brass transition-[width,height,background-color] duration-300", i === picked ? "size-5 bg-sage ring-4 ring-sage/25" : "size-3 bg-forest-950")} />
                )}
                {p.opened.length > 0 && (
                  <span className={cn("absolute bottom-4 whitespace-nowrap text-center text-xs leading-tight transition-colors", i === 0 ? "-left-5" : "-translate-x-1/2", i === picked ? "text-sage" : "text-ivory/80")}>
                    {p.opened.map((name) => <span key={name} className="block">{name}</span>)}
                  </span>
                )}
              </span>
            ))}
          </div>

          <ol className="grid grid-cols-16 border-t border-ivory/12" aria-label="Pick a year, 2011 to 2026">
            {POINTS.map((p, i) => (
              <li key={p.year}>
                <button
                  type="button"
                  aria-pressed={i === picked}
                  aria-label={`${p.year}, ${p.title}`}
                  onClick={() => setPicked(i)}
                  onFocus={() => setPicked(i)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setPicked(i)}
                  className={cn("flex w-full cursor-pointer flex-col items-center gap-2 px-1 pb-4 pt-3 -outline-offset-2 transition-colors", i === picked ? "bg-sage/15 text-sage" : "text-ivory/75 hover:text-ivory")}
                >
                  <span className="font-display text-base tabular-nums">{p.year}</span>
                  <span aria-hidden className="flex h-4 items-center gap-1">
                    {p.nabh && <BadgeCheck className="size-4 text-sage" strokeWidth={1.8} />}
                    {Array.from({ length: p.awards }, (_, k) => <span key={k} className="h-3 w-0.5 rounded-full bg-brass" />)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="flex gap-4 border-t border-ivory/12 p-4 sm:items-center sm:gap-6 sm:p-5">
        <span className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-forest-800 sm:w-36">
          {point.photo ? (
            <Image key={point.photo.src} src={point.photo.src} alt="" fill sizes="9rem" className={point.photo.mount ? "bg-white object-contain p-1.5" : "object-cover"} style={{ objectPosition: point.photo.cutout ? "50% 0%" : point.photo.position }} />
          ) : (
            <Laurel className="absolute inset-0 m-auto w-4/5 text-brass" />
          )}
        </span>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="font-display text-lg leading-snug text-ivory sm:text-xl"><span className="text-brass">{point.year}</span> {point.title}</p>
          <p className="mt-1 text-sm leading-relaxed text-ivory/75">{point.summary}</p>
          <a href={`#year-${point.year}`} className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-sage underline-offset-4 hover:underline">
            Read {point.year} in the story
            <ArrowRight aria-hidden className="size-4" />
          </a>
        </div>
        <Key className="hidden shrink-0 space-y-1.5 self-center pr-3 lg:block" />
      </div>
    </div>
  );
}

/** What the marks under the years mean. */
function Key({ className }: { className?: string }) {
  return (
    <p aria-hidden className={cn("text-xs text-ivory/70", className)}>
      <span className="flex items-center gap-1.5 lg:gap-2"><BadgeCheck className="size-4 text-sage" strokeWidth={1.8} />NABH accreditation</span>
      <span className="flex items-center gap-1.5 lg:gap-2"><span className="h-3 w-0.5 rounded-full bg-brass lg:mx-[7px]" />One award</span>
    </p>
  );
}
