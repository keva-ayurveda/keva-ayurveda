"use client";

import { useCallback, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Doctor } from "@/types";
import { DoctorMiniCard } from "./doctor-mini-card";
import { DoctorPopCard } from "./doctor-pop-card";

/**
 * One horizontal row of team cards: swipe, trackpad / shift-wheel, or the arrows. Cards snap into place.
 * `compact` uses the small card (inner pages); the home page keeps the full one.
 */
export function DoctorsRow({ doctors, compact = false }: { doctors: Doctor[]; compact?: boolean }) {
  const track = useRef<HTMLUListElement | null>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);
  const trackRef = useCallback(
    (el: HTMLUListElement | null) => {
      track.current = el;
      if (el) new ResizeObserver(measure).observe(el);
    },
    [measure],
  );
  const scrollBy = (dir: 1 | -1) => {
    const el = track.current;
    const first = el?.children[0] as HTMLElement | undefined;
    if (!el || !first) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    el.scrollBy({ left: dir * (first.offsetWidth + gap) * 2, behavior: "smooth" });
  };

  return (
    <div role="region" aria-roledescription="carousel" aria-label="Our doctors">
      <div className="mb-1 flex justify-end gap-2">
        {([-1, 1] as const).map((dir) => (
          <button
            key={dir}
            type="button"
            onClick={() => scrollBy(dir)}
            disabled={dir === -1 ? edge.start : edge.end}
            aria-label={dir === -1 ? "Previous doctors" : "Next doctors"}
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-forest-900/25 bg-white/60 text-forest-900 transition-colors duration-300 hover:bg-sage hover:text-forest-950 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-white/60 disabled:hover:text-forest-900"
          >
            {dir === -1 ? <ChevronLeft aria-hidden className="size-5" /> : <ChevronRight aria-hidden className="size-5" />}
          </button>
        ))}
      </div>
      {/* pt-20 leaves room for the heads that rise above each card (overflow-x makes the track clip vertically) */}
      <ul
        ref={trackRef}
        onScroll={measure}
        tabIndex={0}
        aria-label="Doctors, scroll horizontally"
        className={cn(
          "scrollbar-none -mx-4 flex scroll-px-4 snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 sm:gap-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-1 [mask-image:linear-gradient(to_right,transparent,#000_4rem,#000_calc(100%-4rem),transparent)]",
          // the full card's head rises above it, so it needs room on top; the small card does not
          compact ? "pb-6 pt-3 sm:pb-8" : "pb-6 pt-11 sm:pb-14 sm:pt-20",
        )}
      >
        {doctors.map((d) => (
          <li key={d.slug} className={cn("flex w-[calc(50%-0.375rem)] shrink-0 snap-start flex-col", compact ? "sm:w-[12.5rem]" : "sm:w-[15.5rem]")}>
            {compact ? <DoctorMiniCard doctor={d} /> : <DoctorPopCard doctor={d} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
