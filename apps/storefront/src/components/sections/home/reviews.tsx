"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { BadgeCheck, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import type { PlatformReviews } from "@/types";

/** Brand marks, shown beside each rating. Wordmarks (Practo, Lybrate) stand in for the name; Google's "G" sits next to it. */
const LOGOS: Record<string, { src: string; w: number; h: number; wordmark: boolean }> = {
  Practo: { src: "/logos/practo.svg", w: 78, h: 18, wordmark: true },
  Lybrate: { src: "/logos/lybrate.webp", w: 70, h: 22, wordmark: true },
  Google: { src: "/logos/google-g.svg", w: 20, h: 20, wordmark: false },
};

/** A ribbon medal with a star, drawn before each platform's rating. */
export function Medal({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 56" aria-hidden className={className}>
      {/* ribbon: red, with a blue and white stripe down the middle */}
      <path d="M7 2h26v20L20 30 7 22z" fill="#d6402b" />
      <path d="M15 2h10v24.9L20 30l-5-3.1z" fill="#f4efe6" />
      <path d="M17.5 2h5v26.5L20 30l-2.5-1.5z" fill="#2f5d9e" />
      {/* star */}
      <path
        d="M20 25.5l4.3 8.7 9.6 1.4-7 6.8 1.7 9.6L20 47.5 11.4 52l1.7-9.6-7-6.8 9.6-1.4z"
        fill="#f0a52b"
        stroke="#d98a1c"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Reviews side by side on a wide screen; the row flows steadily, one card's width every CARD_SECONDS. */
const PER_VIEW = 3;
const CARD_SECONDS = 4.5;
/** The gap between cards on a wide screen, in px (`lg:gap-6`). */
const GAP = 24;
/** Where the row flows rather than swipes (Tailwind's `lg`). */
const WIDE = "(min-width: 1024px)";
/** A review longer than this is cut to six lines with a "Read more". */
const LONG = 300;

/**
 * Patient reviews by platform (Practo / Lybrate / Google): the original homepage's three, then every story on
 * /testimonials posted on that platform (content/home-reviews.ts). On a wide screen three show at a time and the row
 * flows along steadily, stopping at once while the pointer or keyboard is on it, while a review is opened, off screen, or for a
 * visitor who prefers less motion. On a phone every review is in the swipe row.
 */
export function Reviews({ platforms }: { platforms: PlatformReviews[] }) {
  const [active, setActive] = useState(0);
  // it turns unless the visitor prefers less motion
  const reduced = useSyncExternalStore(subscribeMotion, prefersLessMotion, () => false);
  const playing = !reduced;
  const [held, setHeld] = useState(false); // pointer or focus inside, or off screen
  const [open, setOpen] = useState<Set<number>>(new Set());
  const box = useRef<HTMLDivElement>(null);
  const p = platforms[active];
  const n = p.reviews.length;
  const moves = n > PER_VIEW;
  const track = [
    ...p.reviews.map((r, i) => ({ r, i, clone: false })),
    ...(moves ? p.reviews.slice(0, PER_VIEW).map((r, i) => ({ r, i, clone: true })) : []),
  ];

  // only turn while the section is on screen
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The row's movement, frame by frame: it stops the moment the pointer arrives and goes on the moment it leaves.
  const list = useRef<HTMLUListElement>(null);
  const offset = useRef(0); // px moved along the row
  const running = playing && !held && seen && moves && open.size === 0;
  const run = useRef(running);
  useEffect(() => {
    run.current = running;
  }, [running]);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    if (!moves) {
      // three reviews or fewer (Lybrate) stand still, at the start, wherever the last tab had got to
      offset.current = 0;
      el.style.transform = "";
      return;
    }
    const wide = window.matchMedia(WIDE);
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100); // a background tab does not make it leap
      last = now;
      if (!wide.matches) {
        el.style.transform = ""; // a phone swipes instead
      } else {
        const card = (el.clientWidth - 2 * GAP) / PER_VIEW + GAP; // one card and the gap after it
        if (run.current) offset.current += (card / CARD_SECONDS) * (dt / 1000);
        // past the real reviews, the copies of the first three are on show: carry on from the real first one
        if (offset.current >= n * card) offset.current -= n * card;
        el.style.transform = `translateX(${-offset.current}px)`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moves, n, active]);

  const choose = (i: number) => {
    setActive(i);
    offset.current = 0;
    setOpen(new Set());
  };

  return (
    <div ref={box}>
      {/* one row where it fits; with the patient counts a phone is too narrow, so there the pills wrap, centred */}
      <div role="tablist" aria-label="Review platform" className="flex flex-wrap justify-center gap-1.5 sm:gap-3">
        {platforms.map((r, i) => (
          <button
            key={r.platform}
            role="tab"
            id={`rev-tab-${i}`}
            aria-selected={i === active}
            aria-controls="rev-panel"
            onClick={() => choose(i)}
            className={cn(
              "flex min-h-10 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium transition-colors duration-300 sm:min-h-12 sm:gap-3 sm:px-5 sm:text-sm",
              i === active ? "border-sage bg-sage text-forest-950" : "border-forest-900/25 bg-white/50 text-forest-900 hover:border-forest-900",
            )}
          >
            {(() => {
              const l = LOGOS[r.platform];
              if (!l) return r.platform;
              return (
                <>
                  <Image src={l.src} alt={l.wordmark ? r.platform : ""} width={l.w} height={l.h} unoptimized className="h-3 w-auto sm:h-5" />
                  {!l.wordmark && r.platform}
                </>
              );
            })()}
            <span className="flex items-center gap-0.5 tabular-nums sm:gap-1">
              <Medal className="h-4 w-auto shrink-0 sm:h-6" />
              {r.rating.toFixed(1)}
              {/* the number of patient ratings, once a figure is confirmed for the platform */}
              {r.ratingsCount && <span className="font-normal opacity-75">({r.ratingsCount})</span>}
            </span>
          </button>
        ))}
      </div>

      <div
        id="rev-panel"
        role="tabpanel"
        aria-labelledby={`rev-tab-${active}`}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHeld(false)}
      >
        {/* A phone swipes through every review. A wide screen shows three and the row flows along; the
            first three follow again at the end, so after the last review it carries straight on to the first. */}
        <div className="lg:-mx-3 lg:-mb-9 lg:mt-5 lg:overflow-hidden lg:p-3 lg:pb-12">
          <ul
            aria-live={playing ? "off" : "polite"}
            ref={list}
            className={cn(
              "scrollbar-none -mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6",
              "lg:mx-0 lg:mt-0 lg:snap-none lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0 lg:will-change-transform",
            )}
          >
            {track.map(({ r, i, clone }) => {
              const long = r.text.length > LONG;
              const isOpen = !clone && open.has(i);
              return (
                <li
                  key={`${p.platform}-${clone ? "copy-" : ""}${i}`}
                  aria-hidden={clone || undefined}
                  inert={clone || undefined}
                  className={cn(
                    "flex w-[85%] shrink-0 snap-center flex-col rounded-2xl border border-forest-900/10 bg-ivory p-4 shadow-soft sm:rounded-3xl sm:p-5 lg:w-[calc((100%-3rem)/3)] lg:p-6",
                    clone && "hidden lg:flex",
                  )}
                >
                  <div className="flex text-gold-500" role="img" aria-label={`${p.rating} out of ${p.scale} on ${p.platform}`}>
                    {Array.from({ length: 5 }).map((_, s) => (
                      <Star key={s} aria-hidden className={cn("size-3.5 sm:size-4", s < Math.round(p.rating) ? "fill-current" : "opacity-30")} />
                    ))}
                  </div>
                  {/* six lines kept for every card, so the row does not jump in height as the reviews change */}
                  <div className="mt-3 flex-1 sm:mt-4 lg:min-h-[9.75rem]">
                    <blockquote
                      className={cn(
                        "whitespace-pre-line font-sans text-[13px] font-normal leading-relaxed text-forest-900/90 sm:text-[0.9375rem]",
                        long && !isOpen && "line-clamp-6",
                      )}
                    >
                      “{r.text}”
                    </blockquote>
                    {long && (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setOpen((o) => {
                            const n = new Set(o);
                            if (n.has(i)) n.delete(i);
                            else n.add(i);
                            return n;
                          })
                        }
                        className="mt-1 min-h-9 cursor-pointer text-sm font-semibold text-gold-700 underline-offset-4 hover:underline focus-visible:underline"
                      >
                        {isOpen ? "Show less" : "Read more"}
                      </button>
                    )}
                  </div>
                  <p className="mt-4 flex items-center gap-2 border-t border-forest-900/10 pt-3 font-display text-lg text-forest-900 sm:mt-5 sm:pt-4 sm:text-2xl">
                    {r.name}
                    {r.verified && (
                      <span className="flex items-center gap-1 font-sans text-xs font-medium text-gold-700">
                        <BadgeCheck aria-hidden className="size-3.5 sm:size-4" /> Verified
                      </span>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

      </div>
    </div>
  );
}

const MOTION = "(prefers-reduced-motion: reduce)";
const prefersLessMotion = () => window.matchMedia(MOTION).matches;
const subscribeMotion = (change: () => void) => {
  const m = window.matchMedia(MOTION);
  m.addEventListener("change", change);
  return () => m.removeEventListener("change", change);
};

/** The three platform ratings on their own (logo, medal, score), in the look of the tabs above but not clickable. Used on /best-ayurveda-hospital-in-india, whose original shows the ratings without the written reviews. */
export function PlatformRatings({ platforms, className }: { platforms: PlatformReviews[]; className?: string }) {
  return (
    <ul aria-label="Ratings" className={cn("mx-auto flex max-w-full flex-wrap justify-center gap-1.5 sm:w-max sm:flex-nowrap sm:gap-3", className)}>
      {platforms.map((r) => {
        const l = LOGOS[r.platform];
        return (
          <li key={r.platform} className="flex min-h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-forest-900/25 bg-white/50 px-2.5 text-[11px] font-medium text-forest-900 sm:min-h-12 sm:gap-3 sm:px-6 sm:text-sm">
            <span className="sr-only">
              {r.rating.toFixed(1)} rating on {r.platform}
              {r.ratingsCount && `, from ${r.ratingsCount} patients`}
            </span>
            <span aria-hidden className="flex items-center gap-1 sm:gap-3">
              {l ? <Image src={l.src} alt="" width={l.w} height={l.h} unoptimized className="h-3 w-auto sm:h-5" /> : r.platform}
              {l && !l.wordmark && r.platform}
              <span className="flex items-center gap-0.5 tabular-nums sm:gap-1">
                <Medal className="h-4 w-auto shrink-0 sm:h-6" />
                {r.rating.toFixed(1)}
                {r.ratingsCount && <span className="font-normal opacity-75">({r.ratingsCount})</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
