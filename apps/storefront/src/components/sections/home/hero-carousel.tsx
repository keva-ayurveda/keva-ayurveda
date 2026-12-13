"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { ctaHref } from "@/content/site";
import { heroSlides } from "@/content/home";

const INTERVAL = 6000;
/** A touch swipe turns the slide once it travels this far sideways, and clearly more sideways than up or down. */
const SWIPE_PX = 40;

export function HeroCarousel() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = heroSlides.length;

  // Only the slide on show and the one after it have their photo mounted, so the first screen's download is not
  // shared with four more photos. A slide keeps its photo once mounted, so going back never reloads.
  const [withPhoto, setWithPhoto] = useState<number[]>([0]);
  const go = useCallback(
    (to: number) => {
      const idx = ((to % n) + n) % n;
      setI(idx);
      setWithPhoto((m) => {
        const add = [idx, (idx + 1) % n].filter((x) => !m.includes(x));
        return add.length ? [...m, ...add] : m;
      });
    },
    [n],
  );

  // the second slide's photo loads a moment after the first screen has painted, ready for the first turn
  useEffect(() => {
    const t = setTimeout(() => setWithPhoto((m) => (m.includes(1 % n) ? m : [...m, 1 % n])), 1500);
    return () => clearTimeout(t);
  }, [n]);

  // auto-advance: one timer per slide, so choosing a slide by hand restarts the wait
  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => go(i + 1), INTERVAL);
    return () => clearTimeout(t);
  }, [i, paused, go]);

  // Touch swipe: left for the next slide, right for the previous one. touch-pan-y leaves vertical swipes to the page,
  // so the browser only hands us the sideways ones. A swipe that ends on a button does not also press it.
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return; // desktop uses the dots
    swipeStart.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swiped.current = true;
    go(i + (dx < 0 ? 1 : -1));
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured care"
      className="relative h-[calc(100vw*859/1832)] touch-pan-y overflow-hidden bg-white lg:bg-[radial-gradient(circle_at_0%_calc(100%-1.5rem),rgb(181_217_138/0.3),transparent_28rem),linear-gradient(to_bottom,var(--color-ivory)_4rem,#fff_4rem)] lg:[--hero-h:min(100vw*859/1832,100dvh-8rem)] lg:h-[calc(var(--hero-h)*0.88+5.5rem)]"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (swipeStart.current = null)}
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {heroSlides.map((s, idx) => {
        const active = idx === i;
        const external = s.href === "appointment";
        const photo = withPhoto.includes(idx);
        return (
          <div
            key={s.title}
            role="group"
            aria-roledescription="slide"
            aria-label={`${idx + 1} of ${n}`}
            aria-hidden={!active}
            className={cn("absolute inset-0 transition-opacity duration-1000 ease-in-out", active ? "opacity-100" : "pointer-events-none opacity-0")}
          >
            {/* blurred copy of the same photo (same URL, so no extra download) behind the copy. It is a plain CSS filter, not a
                backdrop-filter, so the translucent navbar above it has nothing live to re-blur and does not flicker. */}
            <div aria-hidden className="absolute inset-x-0 top-0 aspect-[1832/859] overflow-hidden lg:bottom-6 lg:top-16 lg:aspect-auto">
              {photo && <Image src={s.image} alt="" fill loading={idx === 0 ? "eager" : "lazy"} sizes="100vw" className="scale-110 object-cover blur-2xl" />}
            </div>

            {/* the sharp photo always keeps its natural 1832:859 ratio, so it is never cropped. On lg+ it starts below the 4rem
                navbar and its height is capped so the banner plus the stats bar fit the first screen (8rem = top bar + navbar +
                the 1.5rem strip under the photo, which the stats bar overlaps); when capped it sits on the right. On lg+ the bottom 12% of the photo (floor / table edge) is trimmed to keep the banner
                shorter; the top is never cut, and the GIC trophy base ends at ~87% so it stays in view. Its left side fades into the blurred copy, so the
                headline sits on blurred photo, and the subjects on the right stay sharp. */}
            <div className="load-settle absolute inset-x-0 top-0 aspect-[1832/859] [mask-image:linear-gradient(to_right,transparent_8%,#000_48%)] lg:left-auto lg:right-0 lg:top-16 lg:aspect-auto lg:h-[calc(var(--hero-h)*0.88)] lg:w-[calc(var(--hero-h)*1832/859)] lg:[mask-image:linear-gradient(to_right,transparent_10%,#000_40%)]">
              {photo && (
                <Image
                  src={s.image}
                  alt={s.alt}
                  fill
                  priority={idx === 0}
                  fetchPriority={idx === 0 ? "high" : "auto"}
                  sizes="100vw"
                  className="object-cover lg:object-top"
                />
              )}
            </div>

            <div className={cn("relative mx-auto flex h-full w-full max-w-7xl flex-col justify-center px-4 pb-5 pt-0 transition-opacity sm:pb-10 lg:justify-center lg:pt-16 sm:px-6 lg:px-10 lg:pb-24", active ? "opacity-100 delay-500 duration-500" : "opacity-0 duration-300")}>
              <p className="load-lift mb-1.5 inline-flex w-fit items-center gap-1.5 rounded-full border border-forest-900/15 bg-white/60 px-2 py-0.5 text-[7px] font-semibold uppercase tracking-[0.14em] sm:mb-4 sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-[11px] sm:tracking-[0.2em] text-forest-900 backdrop-blur-md">
                <span aria-hidden className="size-1.5 rounded-full bg-gold-500" />
                {s.kicker}
              </p>
              {/* one <h1> per page: only the visible slide is the heading */}
              {active ? (
                <h1 className="load-lift load-d1 max-w-[46%] text-balance font-display text-[0.8rem] font-semibold leading-[1.15] tracking-tight text-forest-950 sm:max-w-[46%] sm:text-3xl lg:max-w-[24rem] lg:text-[2.7rem]">{s.title}</h1>
              ) : (
                <p className="max-w-[46%] text-balance font-display text-[0.8rem] font-semibold leading-[1.15] tracking-tight text-forest-950 sm:max-w-[46%] sm:text-3xl lg:max-w-[24rem] lg:text-[2.7rem]">{s.title}</p>
              )}
              <div className="load-rise load-d2 mt-2 sm:mt-5">
                {external ? (
                  <a
                    href={ctaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={active ? 0 : -1}
                    className="group inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-sage px-2.5 text-[7.5px] tracking-[0.06em] sm:min-h-12 sm:gap-2 sm:px-7 sm:text-sm font-semibold uppercase sm:tracking-[0.12em] text-forest-950 shadow-[0_14px_34px_-10px_rgb(147_218_151/0.75)] transition-[translate,background-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:bg-mint"
                  >
                    {s.cta}
                    <ArrowUpRight aria-hidden className="size-2.5 transition-transform sm:size-4 duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </a>
                ) : (
                  <a
                    href={s.href}
                    tabIndex={active ? 0 : -1}
                    className="group inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-sage px-2.5 text-[7.5px] tracking-[0.06em] sm:min-h-12 sm:gap-2 sm:px-7 sm:text-sm font-semibold uppercase sm:tracking-[0.12em] text-forest-950 shadow-[0_14px_34px_-10px_rgb(147_218_151/0.75)] transition-[translate,background-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:bg-mint"
                  >
                    {s.cta}
                    <ArrowUpRight aria-hidden className="size-2.5 transition-transform sm:size-4 duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Controls */}
      <div className="load-rise load-d5 absolute inset-x-0 bottom-0 z-10 lg:bottom-[6.75rem]">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-5 px-4 sm:px-6 lg:px-10">
          <div className="flex items-center gap-2" role="tablist" aria-label="Choose slide">
            {heroSlides.map((s, idx) => (
              <button
                key={s.title}
                role="tab"
                aria-selected={idx === i}
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => go(idx)}
                className="grid h-8 cursor-pointer place-items-center px-1"
              >
                <span className={cn("block h-1 rounded-full transition-all duration-500", idx === i ? "w-10 bg-gold-500" : "w-4 bg-forest-900/25 hover:bg-forest-900/50")} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <p aria-live="polite" className="sr-only">Slide {i + 1} of {n}</p>
    </div>
  );
}
