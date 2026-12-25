"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Stagger, StaggerItem } from "@/components/ui/reveal";
import { cn } from "@/lib/cn";
import type { Speciality } from "@/types";

/** How many cards phones show before "Show more". */
const FIRST = 6;

/**
 * The speciality cards. On phones only the first six cards show, with a "Show more" button that reveals the
 * rest and then turns into "Show less". From `sm` up everything is always shown.
 * `compact` (the /best-ayurveda-hospital-in-india landing page): smaller cards, six to a row on desktop (two rows), three on phones.
 */
export function SpecialityGrid({ items, compact = false }: { items: Speciality[]; compact?: boolean }) {
  const [all, setAll] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Collapsing removes six cards above the button; keep the button where it was on screen so the page
  // doesn't jump the reader far past the section.
  const toggle = () => {
    const before = toggleRef.current?.getBoundingClientRect().top ?? 0;
    flushSync(() => setAll((v) => !v));
    if (!all) return;
    const after = toggleRef.current?.getBoundingClientRect().top ?? 0;
    window.scrollBy({ top: after - before, behavior: "instant" });
  };
  return (
    <>
      <Stagger as="ul" gap={0.05} className={cn("grid", compact ? "mt-6 grid-cols-3 gap-2 sm:mt-8 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6 lg:gap-4" : "mt-6 grid-cols-2 gap-3 sm:mt-12 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5")}>
        {items.map((s, i) => (
          <StaggerItem as="li" key={s.href} y={20} className={cn(i >= FIRST && !all && "max-sm:hidden")}>
            {/* the still-life photos all end in an empty cream tabletop, so the name sits on it in dark green, centred under
                the centred object like a label on the scene. The photo's lower edge melts into a cream strip of the same
                tone, which carries the name: a long name that wraps grows the strip downward instead of climbing over the
                object, and cards in a row stay the same height. */}
            <Link
              href={s.href}
              className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-md bg-[rgb(244_236_222)] shadow-soft transition-shadow duration-500 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest-900"
            >
              <span className="relative block aspect-[4/3] overflow-hidden bg-forest-950/10 lg:aspect-[3/2]">
                <Image
                  src={s.image}
                  alt=""
                  fill
                  sizes={compact ? "(min-width:1024px) 17vw, (min-width:640px) 25vw, 33vw" : "(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"}
                  className="object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04] motion-reduce:transition-none"
                />
                <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[rgb(244_236_222)] via-[rgb(244_236_222/0.45)] via-15% to-transparent to-40%" />
              </span>
              <span className={cn("relative flex flex-1 justify-center text-center", compact ? "-mt-3 px-1.5 pb-2.5 sm:-mt-4 sm:px-2.5 sm:pb-3" : "-mt-5 px-2.5 pb-3 sm:-mt-7 sm:px-4 sm:pb-4")}>
                <span className={cn("text-balance font-display font-medium leading-snug tracking-[-0.01em] text-forest-950 transition-colors duration-300 group-hover:text-gold-700", compact ? "text-xs sm:text-sm" : "text-[14px] sm:text-lg")}>
                  {s.title}
                </span>
              </span>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>

      {/* phones only: reveals the remaining cards, then hides them again */}
      <div className="mt-4 text-center sm:hidden">
        <button
          ref={toggleRef}
          type="button"
          onClick={toggle}
          aria-expanded={all}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-forest-900/25 bg-white/60 px-6 text-sm font-medium text-forest-900 transition-colors hover:bg-sage"
        >
          {all ? "Show less" : "Show more"}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", all && "rotate-180")} />
        </button>
      </div>
    </>
  );
}
