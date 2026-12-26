"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { growthChapters, yearsOf, type GrowthChapter, type GrowthYear } from "@/content/spotlight";
import { KIND, POINT_ICON } from "./kind";
import { hasPicture, Honour, YearPhoto } from "./year-photo";

/** The year being read: the last entry whose top has passed 55% of the viewport (-1 before the first). */
function useCurrentEntry() {
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const ol = list.current;
      if (!ol) return;
      const line = window.innerHeight * 0.55;
      let last = -1;
      for (let i = 0; i < ol.children.length; i++) {
        if (ol.children[i]!.getBoundingClientRect().top <= line) last = i;
      }
      setActive(last);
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

  return { list, active };
}

/**
 * The fifteen years in four chapters. Each opens on a full-width photo. Under it, on wide screens, a tall picture stays
 * in view and changes with the year being read; on phones and tablets the years run down a timeline rail, each with a
 * short picture, or its award in a small laurel when it has none (Keva, 27 Dec 2026).
 */
export function JourneyChapters() {
  return (
    <section aria-labelledby="journey-title" className="pt-9 sm:pt-12 lg:pt-20">
      <Container>
        <Reveal>
          <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-gold-700">
            <span aria-hidden className="h-px w-8 bg-current opacity-60" />
            Year by year
          </p>
          <h2 id="journey-title" className="mt-3 max-w-3xl scroll-mt-28 text-balance text-[1.75rem] leading-tight text-forest-900 sm:text-4xl lg:text-5xl">
            Fifteen years, four chapters
          </h2>
        </Reveal>
      </Container>
      <div className="mt-8 lg:mt-12">
        {growthChapters.map((c, i) => (
          <Chapter key={c.id} chapter={c} index={i} />
        ))}
      </div>
    </section>
  );
}

function Chapter({ chapter, index }: { chapter: GrowthChapter; index: number }) {
  const years = yearsOf(chapter);
  const { list, active } = useCurrentEntry();
  const shown = Math.max(active, 0);
  return (
    <section aria-labelledby={`chapter-${chapter.id}`}>
      <div className="relative isolate flex min-h-[26rem] items-end overflow-clip bg-forest-950 text-ivory lg:min-h-[78svh]">
        <div aria-hidden className="absolute inset-0 -z-10">
          {chapter.framed ? (
            <FramedPrints photos={chapter.photos} />
          ) : (
            <>
              {/* phones: a pair is stacked; a set of three shows its middle photo large, with the other two under the fade */}
              <div className={cn("absolute inset-0 grid gap-1", chapter.photos.length === 2 && "grid-rows-[3fr_2fr] sm:grid-cols-2 sm:grid-rows-1", chapter.photos.length > 2 && "grid-cols-2 grid-rows-[3fr_2fr] sm:grid-cols-3 sm:grid-rows-1")}>
                {chapter.photos.map((p, i) => (
                  <div key={p.src} className={cn("relative overflow-hidden", chapter.photos.length > 2 && i === 1 && "order-first col-span-2 sm:order-none sm:col-span-1")}>
                    <Image src={p.src} alt="" fill sizes={chapter.photos.length > 1 ? `(min-width: 640px) ${Math.ceil(100 / chapter.photos.length)}vw, 100vw` : "100vw"} className="spotlight-drift object-cover" style={{ objectPosition: p.position }} />
                  </div>
                ))}
              </div>
              <div className="absolute inset-0 bg-linear-to-t from-forest-950 via-forest-950/65 to-forest-950/10" />
            </>
          )}
        </div>
        <Container className="pb-9 pt-32 lg:pb-16">
          <Reveal slow>
            <p className="font-display text-sm tracking-[0.16em] text-brass">Chapter {index + 1} of {growthChapters.length}</p>
            <p aria-hidden className="mt-3 font-display text-2xl tabular-nums text-ivory/85 sm:text-3xl">{chapter.from} – {chapter.to}</p>
            <h3 id={`chapter-${chapter.id}`} className="mt-2 max-w-4xl text-balance text-4xl text-ivory sm:text-6xl lg:text-7xl">
              <span className="sr-only">{chapter.from} to {chapter.to}: </span>
              {chapter.title}
            </h3>
            <p className="mt-4 max-w-xl leading-relaxed text-ivory/85 sm:text-lg">{chapter.summary}</p>
          </Reveal>
        </Container>
      </div>

      <Container className="py-9 sm:py-12 lg:grid lg:grid-cols-2 lg:gap-x-16 lg:py-20">
        <div className="hidden lg:block">
          <div className="sticky top-28 h-[calc(100svh-9rem)] max-h-[46rem] overflow-hidden rounded-3xl bg-forest-900 shadow-lift">
            {/* one picture ahead of the reader is loaded, so the change never shows an empty frame */}
            {years.map((y, i) =>
              i <= shown + 1 ? (
                <div
                  key={y.year}
                  aria-hidden={i !== shown}
                  className={cn("absolute inset-0 transition-[opacity,transform] duration-1000 ease-out motion-reduce:transition-none", i === shown ? "scale-100 opacity-100" : "scale-105 opacity-0")}
                >
                  <YearPhoto year={y} sizes="(min-width: 1280px) 36rem, 45vw" />
                </div>
              ) : null,
            )}
            <ol aria-hidden className="absolute right-6 bottom-8 flex flex-col gap-1.5">
              {years.map((y, i) => (
                <li key={y.year} className={cn("w-1 rounded-full transition-all duration-500", i === shown ? "h-8 bg-sage" : "h-3 bg-ivory/40")} />
              ))}
            </ol>
          </div>
        </div>
        {/* the rail: a line down the left with a mark per year; gone on wide screens, where the sticky picture does that job */}
        <ol ref={list} className="ml-1.5 space-y-8 border-l border-forest-900/15 pl-6 sm:ml-2 sm:space-y-10 sm:pl-8 lg:ml-0 lg:space-y-0 lg:border-0 lg:pl-0">
          {years.map((y, i) => (
            <YearEntry key={y.year} year={y} current={i === shown} />
          ))}
        </ol>
      </Container>
    </section>
  );
}

/** Prints hung on a green wall: along the top on phones, on the right on wide screens, clear of the chapter's title. */
function FramedPrints({ photos }: { photos: GrowthChapter["photos"] }) {
  return (
    <div className="absolute inset-0 bg-[radial-gradient(50rem_34rem_at_70%_35%,var(--color-forest-700),var(--color-forest-950)_80%)]">
      <Container className="flex h-full items-start justify-center gap-3 pt-5 sm:gap-6 sm:pt-10 lg:items-center lg:justify-end lg:pb-24 lg:pt-0">
        {photos.map((p, i) => (
          <div key={p.src} className={cn("relative aspect-[10/11] w-full max-w-48 bg-white p-1.5 shadow-lift lg:max-w-72 lg:p-2.5", ["-rotate-2", "translate-y-2 rotate-1 sm:translate-y-4", "rotate-3"][i % 3])}>
            <span className="relative block size-full">
              <Image src={p.src} alt="" fill sizes="(min-width: 1024px) 18rem, 33vw" className="object-contain" />
            </span>
          </div>
        ))}
      </Container>
    </div>
  );
}

function YearEntry({ year: y, current }: { year: GrowthYear; current: boolean }) {
  return (
    <li id={`year-${y.year}`} className="relative scroll-mt-24 lg:flex lg:min-h-[min(62svh,34rem)] lg:flex-col lg:justify-center lg:py-10">
      {/* the mark on the rail, level with the year */}
      <span aria-hidden className="absolute top-2 -left-6 size-3 -translate-x-1/2 rounded-full border-2 border-gold-500 bg-ivory sm:-left-8 lg:hidden" />
      <div className={cn("transition-opacity duration-500", !current && "lg:opacity-55")}>
        <p aria-hidden className="font-display text-xl leading-7 tabular-nums text-gold-700">{y.year}</p>
        <Reveal className="mt-3 lg:hidden">
          {hasPicture(y) ? (
            <YearPhoto year={y} compact sizes="(min-width: 1024px) 1px, 100vw" />
          ) : (
            <Honour year={y} />
          )}
        </Reveal>
        <h4 className="mt-3 text-[1.375rem] leading-snug text-forest-900 sm:mt-4 sm:text-3xl lg:mt-1 lg:text-4xl">
          <span className="sr-only">{y.year}: </span>
          {y.title}
        </h4>
        {y.tag && <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-gold-700">{y.tag}</p>}
        <ul className="mt-3 divide-y divide-forest-900/10 border-t border-forest-900/10 sm:mt-5 lg:border-b">
          {y.points.map((p) => {
            const PointIcon = p.icon ? POINT_ICON[p.icon] : KIND[p.kind].icon;
            return (
              <li key={p.text} className="flex gap-3 py-2.5 leading-normal text-ink-soft sm:py-3 sm:leading-relaxed">
                <PointIcon aria-hidden className="mt-1 size-4 shrink-0 text-forest-900" strokeWidth={1.8} />
                <span>
                  <span className="sr-only">{KIND[p.kind].label}: </span>
                  {p.text}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
}
