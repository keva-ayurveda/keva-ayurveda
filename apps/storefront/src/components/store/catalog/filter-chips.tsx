"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { Check, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export interface Chip {
  label: string;
  href: string;
  active: boolean;
  count?: number;
}

/** Shows a small spinner on the chip that was just pressed until its page arrives. */
function Pending({ active }: { active: boolean }) {
  const { pending } = useLinkStatus();
  if (pending) return <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />;
  return active ? <Check aria-hidden className="size-3.5" strokeWidth={2.4} /> : null;
}

/** Soft fade on whichever edge still has chips hidden behind it. */
function edgeMask(start: boolean, end: boolean): string | undefined {
  if (!start && !end) return undefined;
  const left = start ? "transparent 0, black 3rem" : "black 0";
  const right = end ? "black calc(100% - 3rem), transparent 100%" : "black 100%";
  return `linear-gradient(to right, ${left}, ${right})`;
}

/**
 * Collection filters as plain links (they work without JavaScript and can be shared), kept to one
 * line at every width: the row scrolls sideways, fades at an edge that has more chips behind it,
 * and on larger screens shows arrow buttons for mouse users. The selected chip is scrolled into
 * view on load, so a filter picked from the far end stays visible.
 */
export function FilterChips({ chips, label }: { chips: Chip[]; label: string }) {
  const rowRef = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const start = el.scrollLeft > 2;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
  }, []);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    // Bring the selected chip into view without moving the page itself.
    const active = el.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) {
      const target = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
      el.scrollLeft = Math.max(0, target);
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, chips]);

  const page = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: reduce ? "auto" : "smooth" });
  };

  const mask = edgeMask(more.start, more.end);

  return (
    <nav aria-label={label} className="relative -mx-4 min-w-0 sm:mx-0">
      <ul
        ref={rowRef}
        onScroll={measure}
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
        className="scrollbar-none flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-1 sm:px-0"
      >
        {chips.map((c) => (
          <li key={c.href} className="shrink-0">
            <Link
              href={c.href}
              prefetch
              scroll={false}
              aria-current={c.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-200",
                c.active
                  ? "border-forest-900 bg-forest-900 text-ivory"
                  : "border-forest-900/12 bg-white/70 text-forest-900 hover:border-sage hover:bg-sage-100",
              )}
            >
              <Pending active={c.active} />
              {c.label}
              {typeof c.count === "number" && (
                <span className={cn("text-xs tabular-nums", c.active ? "text-ivory/70" : "text-ink-soft/80")}>
                  <span className="sr-only">(</span>
                  {c.count}
                  <span className="sr-only"> products)</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>

      {/* Mouse users get arrows; touch users swipe. Hidden from the tab order: every chip is already reachable. */}
      {(["start", "end"] as const).map((side) =>
        more[side] ? (
          <button
            key={side}
            type="button"
            tabIndex={-1}
            aria-label={side === "start" ? "Show previous collections" : "Show more collections"}
            onClick={() => page(side === "start" ? -1 : 1)}
            className={cn(
              "absolute top-1/2 hidden size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-forest-900/12 bg-ivory text-forest-900 shadow-[0_6px_16px_-8px_rgb(13_31_23/0.35)] transition-colors hover:bg-sage-100 sm:grid",
              side === "start" ? "left-0" : "right-0",
            )}
          >
            {side === "start" ? <ChevronLeft aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
          </button>
        ) : null,
      )}
    </nav>
  );
}
