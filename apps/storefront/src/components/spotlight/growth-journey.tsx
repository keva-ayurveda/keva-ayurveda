"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Building2, Hospital, Medal, Network, Smartphone, Star, Trees, Trophy, type LucideIcon } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import { growthYears, type JourneyIcon } from "@/content/spotlight";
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
 * The Keva journey, year by year. From `lg` the line runs down the middle with a stop per year, and the years
 * sit on alternate sides of it, each sliding in from its own side as the page scrolls. On phones and tablets
 * the line is on the left and every year is to its right. The line fills down to the reading position and the
 * stops it has passed turn sage. Nothing is pinned.
 */
export function GrowthJourney() {
  const list = useRef<HTMLOListElement>(null);
  const [state, setState] = useState({ fill: 0, active: 0 });

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const ol = list.current;
      if (!ol) return;
      const line = window.innerHeight * 0.55;
      const r = ol.getBoundingClientRect();
      const fill = Math.round(Math.min(Math.max(line - r.top, 0), r.height));
      let active = 0;
      for (let i = 0; i < ol.children.length; i++) {
        if (ol.children[i].getBoundingClientRect().top <= line) active = i;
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

  const { fill, active } = state;

  return (
    <div className="relative">
      {/* the line: a faint dashed track, and the part already travelled */}
      <span aria-hidden className="absolute bottom-0 left-[1.3125rem] top-0 border-l-2 border-dashed border-forest-900/20 lg:left-1/2 lg:-translate-x-1/2" />
      <span aria-hidden className="absolute left-[1.3125rem] top-0 w-0.5 rounded-full bg-forest-900 lg:left-1/2 lg:-translate-x-1/2" style={{ height: fill }} />

      <ol ref={list} className="relative space-y-10 lg:space-y-6">
        {growthYears.map((y, i) => {
          const StopIcon = STOP_ICON[y.map.icon];
          const done = i <= active && fill > 0;
          const on = i === active && fill > 0;
          const left = i % 2 === 0; // from lg: even years on the left of the line, odd years on the right
          const from = left ? "left" : "right";
          return (
            <li key={y.year} id={`year-${y.year}`} className="relative scroll-mt-32 pl-16 lg:grid lg:grid-cols-2 lg:gap-x-28 lg:pl-0">
              <span
                aria-hidden
                className={cn(
                  "absolute left-0 top-0 grid size-11 place-items-center rounded-full border-2 transition-colors duration-500 lg:left-1/2 lg:size-14 lg:-translate-x-1/2",
                  done ? "border-sage bg-sage text-forest-950" : "border-forest-900/20 bg-ivory text-forest-900",
                  on && "ring-4 ring-sage/50",
                )}
              >
                <StopIcon className="size-5 lg:size-6" strokeWidth={1.6} />
              </span>

              <div className={left ? "lg:col-start-1" : "lg:col-start-2"}>
                <div className={cn(left && "lg:text-right")}>
                  <p className={cn("font-display text-5xl leading-none tabular-nums transition-colors duration-500 lg:text-7xl", done ? "text-forest-900" : "text-forest-900/35")}>
                    {y.year}
                  </p>
                  <Reveal from={from} className="mt-3">
                    <h3 className="text-balance font-display text-2xl leading-tight text-forest-900 sm:text-3xl">{y.title}</h3>
                    {y.tag && <p className="mt-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-gold-700">{y.tag}</p>}
                  </Reveal>
                </div>
                <ul className="mt-4 space-y-2.5">
                  {y.points.map((p, j) => {
                    const KindIcon = KIND[p.kind].icon;
                    return (
                      <li key={p.text}>
                        <Reveal from={from} delay={120 + j * 110}>
                          <span className="flex gap-3 rounded-2xl bg-ivory/90 px-4 py-3 text-sm leading-relaxed text-ink-soft shadow-soft sm:text-[15px]">
                            <KindIcon aria-hidden className="mt-1 size-4 shrink-0 text-forest-900" strokeWidth={1.8} />
                            <span>
                              <span className="sr-only">{KIND[p.kind].label}: </span>
                              {p.text}
                            </span>
                          </span>
                        </Reveal>
                      </li>
                    );
                  })}
                </ul>
                {y.image && (
                  <Reveal from={from} delay={200} className={cn("mt-6 flex", left && "lg:justify-end")}>
                    <div className="relative mr-2 size-40 border border-forest-900 bg-sand shadow-[8px_8px_0_0_var(--color-sage)] lg:size-48">
                      <Image src={y.image.src} alt={y.image.alt} fill sizes="12rem" className="object-cover" />
                    </div>
                  </Reveal>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
