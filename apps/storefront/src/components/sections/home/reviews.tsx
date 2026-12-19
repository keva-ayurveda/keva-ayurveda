"use client";

import { useState } from "react";
import Image from "next/image";
import { BadgeCheck, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { reviewPlatforms } from "@/content/home";

/** Brand marks, shown beside each rating. Wordmarks (Practo, Lybrate) stand in for the name; Google's "G" sits next to it. */
const LOGOS: Record<string, { src: string; w: number; h: number; wordmark: boolean }> = {
  Practo: { src: "/logos/practo.svg", w: 78, h: 18, wordmark: true },
  Lybrate: { src: "/logos/lybrate.webp", w: 70, h: 22, wordmark: true },
  Google: { src: "/logos/google-g.svg", w: 20, h: 20, wordmark: false },
};

/** Patient reviews, verbatim from the original, grouped by platform (Practo / Lybrate / Google). */
export function Reviews() {
  const [active, setActive] = useState(0);
  const p = reviewPlatforms[active];

  return (
    <div>
      {/* one row on every width: compact pills below sm; if a very narrow phone still cannot fit them, the row scrolls instead of wrapping */}
      <div role="tablist" aria-label="Review platform" className="scrollbar-none mx-auto flex w-max max-w-full flex-nowrap gap-1 overflow-x-auto sm:gap-3">
        {reviewPlatforms.map((r, i) => (
          <button
            key={r.platform}
            role="tab"
            id={`rev-tab-${i}`}
            aria-selected={i === active}
            aria-controls="rev-panel"
            onClick={() => setActive(i)}
            className={cn(
              "flex min-h-10 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-medium transition-colors duration-300 sm:min-h-12 sm:gap-3 sm:px-6 sm:text-sm",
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
              <Star aria-hidden className="size-3 fill-current sm:size-3.5" />
              {r.rating.toFixed(1)}
            </span>
          </button>
        ))}
      </div>

      <ul id="rev-panel" role="tabpanel" aria-labelledby={`rev-tab-${active}`} className="scrollbar-none -mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:mt-8 lg:grid lg:grid-cols-3 lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0">
        {p.reviews.map((r) => (
          <li key={r.name} className="flex w-[85%] shrink-0 snap-center flex-col rounded-2xl border border-forest-900/10 bg-ivory p-4 shadow-soft sm:rounded-3xl sm:p-5 lg:w-auto lg:p-6">
            <div className="flex text-gold-500" role="img" aria-label={`${p.rating} out of ${p.scale} on ${p.platform}`}>
              {Array.from({ length: 5 }).map((_, s) => (
                <Star key={s} aria-hidden className={cn("size-3.5 sm:size-4", s < Math.round(p.rating) ? "fill-current" : "opacity-30")} />
              ))}
            </div>
            <blockquote className="mt-3 flex-1 font-sans text-[13px] font-normal leading-relaxed text-forest-900/90 sm:mt-4 sm:text-[15px]">“{r.text}”</blockquote>
            <p className="mt-4 flex items-center gap-2 border-t border-forest-900/10 pt-3 font-display text-lg text-forest-900 sm:mt-5 sm:pt-4 sm:text-2xl">
              {r.name}
              {r.verified && (
                <span className="flex items-center gap-1 font-sans text-xs font-medium text-gold-700">
                  <BadgeCheck aria-hidden className="size-3.5 sm:size-4" /> Verified
                </span>
              )}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The three platform ratings on their own (logo, star, score), in the look of the tabs above but not clickable. Used on /holistic-care, whose original shows the ratings without the written reviews. */
export function PlatformRatings({ className }: { className?: string }) {
  return (
    <ul aria-label="Ratings" className={cn("mx-auto flex w-max max-w-full flex-nowrap gap-1 sm:gap-3", className)}>
      {reviewPlatforms.map((r) => {
        const l = LOGOS[r.platform];
        return (
          <li key={r.platform} className="flex min-h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-forest-900/25 bg-white/50 px-2.5 text-[11px] font-medium text-forest-900 sm:min-h-12 sm:gap-3 sm:px-6 sm:text-sm">
            <span className="sr-only">{r.rating.toFixed(1)} rating on {r.platform}</span>
            <span aria-hidden className="flex items-center gap-1 sm:gap-3">
              {l ? <Image src={l.src} alt="" width={l.w} height={l.h} unoptimized className="h-3 w-auto sm:h-5" /> : r.platform}
              {l && !l.wordmark && r.platform}
              <span className="flex items-center gap-0.5 tabular-nums sm:gap-1">
                <Star className="size-3 fill-current sm:size-3.5" />
                {r.rating.toFixed(1)}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
