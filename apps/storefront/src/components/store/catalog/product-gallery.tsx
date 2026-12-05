"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { MediaPlaceholder } from "./media-placeholder";

type Photo = { url: string; alt: string };

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Product photos. The main frame is a native scroll-snap track, so phones swipe it with no library
 * and it still shows the first photo without JavaScript. Thumbnails, arrows and the arrow keys move it.
 */
export function ProductGallery({ images, title }: { images: Photo[]; title: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const count = images.length;

  const go = useCallback(
    (i: number) => {
      const el = track.current;
      if (!el || !count) return;
      const to = (i + count) % count;
      el.scrollTo({ left: to * el.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
      setActive(to);
    },
    [count],
  );

  // Follow swipes: the active photo is whichever one the track has snapped to.
  useEffect(() => {
    const el = track.current;
    if (!el || count < 2) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setActive(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1))));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
    };
  }, [count]);

  if (!count) {
    return (
      <div className="aspect-square overflow-hidden rounded-[2rem] border border-forest-900/10 shadow-soft">
        <MediaPlaceholder title={title} large />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={`Photos of ${title}`}
        className="group/gallery relative overflow-hidden rounded-[2rem] border border-forest-900/10 bg-gradient-to-br from-cream via-ivory to-sage-100 shadow-soft"
      >
        <div
          ref={track}
          tabIndex={count > 1 ? 0 : undefined}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              go(active + 1);
            }
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              go(active - 1);
            }
          }}
          className="scrollbar-none flex aspect-square snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-[2rem] focus-visible:outline-offset-[-4px]"
        >
          {images.map((img, i) => (
            <div
              key={img.url}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={count > 1 && i !== active ? true : undefined}
              className="relative aspect-square w-full shrink-0 snap-center"
            >
              <Image
                src={img.url}
                alt={img.alt}
                fill
                sizes="(min-width: 1024px) 46vw, 100vw"
                preload={i === 0}
                loading={i === 0 ? "eager" : "lazy"}
                className="object-cover"
              />
            </div>
          ))}
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(active - 1)}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 hidden size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/85 text-forest-900 opacity-0 shadow-soft backdrop-blur transition-opacity duration-300 hover:bg-white focus-visible:opacity-100 group-hover/gallery:opacity-100 sm:grid"
            >
              <ChevronLeft aria-hidden className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => go(active + 1)}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 hidden size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/85 text-forest-900 opacity-0 shadow-soft backdrop-blur transition-opacity duration-300 hover:bg-white focus-visible:opacity-100 group-hover/gallery:opacity-100 sm:grid"
            >
              <ChevronRight aria-hidden className="size-5" />
            </button>
            <p
              aria-live="polite"
              className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-forest-950/70 px-3 py-1 text-xs font-medium tabular-nums text-white backdrop-blur"
            >
              {active + 1} / {count}
            </p>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 py-1 sm:gap-3" aria-label="Choose a photo">
          {images.map((img, i) => (
            <li key={img.url} className="shrink-0">
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={`Show photo ${i + 1} of ${count}`}
                aria-current={i === active ? "true" : undefined}
                className={cn(
                  "relative block size-16 cursor-pointer overflow-hidden rounded-2xl border-2 bg-cream transition-[border-color,opacity] duration-200 sm:size-20",
                  i === active ? "border-gold-500" : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                <Image src={img.url} alt="" fill sizes="80px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
