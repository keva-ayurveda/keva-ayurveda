"use client";

import Image from "next/image";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { HealingStory } from "@/content/testimonials";

/** How many stories a speciality shows when opened, and how many each "Show more" adds. */
const STEP = 5;

/** Brand marks beside a story, as in the home page's reviews. */
const LOGOS: Record<string, { src: string; w: number; h: number }> = {
  Practo: { src: "/logos/practo.svg", w: 61, h: 14 },
  Lybrate: { src: "/logos/lybrate.webp", w: 51, h: 16 },
  Google: { src: "/logos/google-g.svg", w: 16, h: 16 },
};

/**
 * One speciality's stories as full-width rows with a hairline between them: the first five, then "Show more"
 * adds five at a time. Every story is in the page's HTML from the start (the later ones are only hidden), so
 * search engines read them all. `after` sits on the same line as "Show more" (the link to the speciality's page).
 */
export function StoryList({ stories, label, after }: { stories: HealingStory[]; label: string; after?: React.ReactNode }) {
  const [shown, setShown] = useState(STEP);
  const left = stories.length - shown;

  return (
    <>
      {/* a line above every story but the first, so none is left under the last one shown */}
      <ul>
        {stories.map((story, i) => {
          const logo = story.source ? LOGOS[story.source] : undefined;
          return (
            <li key={`${story.name}-${story.text.slice(0, 32)}`} hidden={i >= shown} className="border-forest-900/10 py-5 first:pt-1 not-first:border-t sm:py-6">
              <figure>
                <blockquote className="whitespace-pre-line text-pretty text-[0.9375rem] leading-relaxed text-forest-900/90 sm:text-base">
                  {story.text}
                </blockquote>
                <figcaption className="mt-3 flex items-center gap-3">
                  <span className="text-sm font-semibold text-forest-900">{story.name}</span>
                  {logo && story.source && (
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-soft">
                      <Image src={logo.src} alt="" width={logo.w} height={logo.h} className="h-3.5 w-auto" />
                      {story.source === "Google" ? "Google" : <span className="sr-only">{story.source}</span>}
                    </span>
                  )}
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-x-8">
        {left > 0 && (
          <button
            type="button"
            onClick={() => setShown((n) => n + STEP)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-gold-700 underline-offset-4 transition-colors duration-200 hover:text-forest-900 hover:underline"
          >
            Show more
            <span className="sr-only">
              {" "}
              {label} healing stories ({left} left)
            </span>
            <ChevronDown aria-hidden className="size-4" />
          </button>
        )}
        {after}
      </div>
    </>
  );
}
