"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Building2, Hospital, Medal, Network, Smartphone, Star, Trees, Trophy, type LucideIcon } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { growthChapters, yearsOf, type GrowthChapter, type GrowthYear, type JourneyIcon } from "@/content/spotlight";
import { KIND } from "./kind";

const STOP_ICON: Record<JourneyIcon, LucideIcon> = {
  clinic: Building2,
  star: Star,
  branch: Hospital,
  trophy: Trophy,
  nabh: BadgeCheck,
  medal: Medal,
  digital: Smartphone,
  retreat: Trees,
  network: Network,
};

/**
 * How far down a list the reader is: the line beside it fills to the reading position (55% down the viewport) and the
 * entries above that position count as read. One scroll listener per list, shared by every chapter.
 */
function useReadingLine() {
  const list = useRef<HTMLOListElement>(null);
  const [state, setState] = useState({ fill: 0, active: -1 });

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const ol = list.current;
      if (!ol) return;
      const line = window.innerHeight * 0.55;
      const r = ol.getBoundingClientRect();
      const fill = Math.round(Math.min(Math.max(line - r.top, 0), r.height));
      let active = -1;
      for (let i = 0; i < ol.children.length; i++) {
        if (ol.children[i]!.getBoundingClientRect().top <= line) active = i;
      }
      setState((s) => (s.fill === fill && s.active === active ? s : { fill, active }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    raf = requestAnimationFrame(update);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return { list, ...state };
}

/**
 * The fifteen years in four chapters. On wide screens each chapter's name and summary stay in view on the left while
 * its years scroll past on the right; a line beside the years fills down to the reading position and the stops it
 * has passed turn sage. On phones the chapter heading sits above its years and the line runs down the left.
 */
export function JourneyChapters() {
  return (
    <section aria-labelledby="journey-title" className="py-12 lg:py-20">
      <Container>
        <Reveal>
          <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-gold-700">
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            Year by year
          </p>
          <h2 id="journey-title" className="mt-3 max-w-3xl text-balance text-[1.75rem] leading-tight text-forest-900 sm:text-4xl lg:text-5xl">
            Fifteen years, four chapters
          </h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-ink-soft">
            The same fifteen years, read in order: which centre opened, which accreditation arrived, which award was won, and when.
          </p>
        </Reveal>
        <div className="mt-10 space-y-16 lg:mt-16 lg:space-y-28">
          {growthChapters.map((c, i) => (
            <Chapter key={c.id} chapter={c} index={i} />
          ))}
        </div>
      </Container>
    </section>
  );
}

function Chapter({ chapter, index }: { chapter: GrowthChapter; index: number }) {
  const years = yearsOf(chapter);
  const { list, fill, active } = useReadingLine();
  const started = fill > 0;
  return (
    <section aria-labelledby={`chapter-${chapter.id}`} className="lg:grid lg:grid-cols-12 lg:gap-x-12">
      <div className="lg:col-span-4">
        <div className="lg:sticky lg:top-28">
          <Reveal>
            <p className="font-display text-sm tracking-[0.16em] text-gold-700">Chapter {index + 1} of {growthChapters.length}</p>
            <p aria-hidden className="mt-3 font-display text-4xl leading-none tabular-nums text-forest-900 sm:text-5xl">
              {chapter.from}
              <span className="text-forest-900/35"> – </span>
              {chapter.to}
            </p>
            <h3 id={`chapter-${chapter.id}`} className="mt-3 text-2xl text-forest-900 sm:text-3xl">
              <span className="sr-only">{chapter.from} to {chapter.to}: </span>
              {chapter.title}
            </h3>
            <p className="mt-3 max-w-sm leading-relaxed text-ink-soft">{chapter.summary}</p>
            {/* which years the reader has passed, as a row of marks that fill in */}
            <ol aria-hidden className="mt-5 flex gap-1.5">
              {years.map((y, i) => (
                <li key={y.year} className={cn("h-1.5 w-7 rounded-full transition-colors duration-500", started && i <= active ? "bg-sage" : "bg-forest-900/10")} />
              ))}
            </ol>
          </Reveal>
        </div>
      </div>

      <div className="relative mt-8 lg:col-span-8 lg:mt-0">
        <span aria-hidden className="absolute bottom-0 left-[1.3125rem] top-0 border-l-2 border-dashed border-forest-900/15" />
        <span aria-hidden className="absolute left-[1.3125rem] top-0 w-0.5 rounded-full bg-forest-900 transition-[height] duration-150 ease-linear" style={{ height: fill }} />
        <ol ref={list} className="relative space-y-12 lg:space-y-14">
          {years.map((y, i) => (
            <YearEntry key={y.year} year={y} done={started && i <= active} current={started && i === active} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function YearEntry({ year: y, done, current }: { year: GrowthYear; done: boolean; current: boolean }) {
  const StopIcon = STOP_ICON[y.map.icon];
  return (
    <li id={`year-${y.year}`} className="relative scroll-mt-28 pl-16 sm:pl-[4.5rem]">
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1 grid size-11 place-items-center rounded-full border-2 transition-colors duration-500",
          done ? "border-sage bg-sage text-forest-950" : "border-forest-900/15 bg-ivory text-forest-900/70",
          current && "ring-4 ring-sage/40",
        )}
      >
        <StopIcon className="size-5" strokeWidth={1.6} />
      </span>

      <Reveal>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p aria-hidden className={cn("font-display text-5xl leading-none tabular-nums transition-colors duration-500 sm:text-6xl", done ? "text-forest-900" : "text-forest-900/30")}>
            {y.year}
          </p>
          <h4 className="text-xl text-forest-900 sm:text-2xl">
            <span className="sr-only">{y.year}: </span>
            {y.title}
          </h4>
        </div>
        {y.tag && <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-gold-700">{y.tag}</p>}
      </Reveal>

      <div className={cn("mt-4 gap-6", y.image && "sm:flex sm:items-start sm:justify-between")}>
        <Reveal delay={90} className="min-w-0 flex-1">
          <ul className="divide-y divide-forest-900/10 border-y border-forest-900/10">
            {y.points.map((p) => {
              const KindIcon = KIND[p.kind].icon;
              return (
                <li key={p.text} className="flex gap-3 py-2.5 text-[15px] leading-relaxed text-ink-soft">
                  <KindIcon aria-hidden className="mt-1 size-4 shrink-0 text-forest-900" strokeWidth={1.8} />
                  <span>
                    <span className="sr-only">{KIND[p.kind].label}: </span>
                    {p.text}
                  </span>
                </li>
              );
            })}
          </ul>
        </Reveal>
        {y.image && (
          <Reveal delay={160} className="mt-5 shrink-0 sm:mt-0">
            <figure className="relative mr-2 size-36 border border-forest-900 bg-sand shadow-[8px_8px_0_0_var(--color-sage)] sm:size-44">
              <Image src={y.image.src} alt={y.image.alt} fill sizes="11rem" className="object-cover" />
            </figure>
          </Reveal>
        )}
      </div>
    </li>
  );
}
